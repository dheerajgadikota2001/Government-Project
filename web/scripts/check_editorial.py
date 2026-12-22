"""Gate for the hand-written lead stories of the district paper (site/editorial/<slug>.json).

A lead story is written by a person (or drafted by an agent and read by a person), so this
script does not judge the writing. It checks the things a reader must be able to trust:

1. Every story points at an item we actually gathered for that district (its url): in
   ../backend/seed/district_happenings_seed.json, or in ../backend/seed/news_on_air.json when the
   broadcaster's headline names a place in it. State-wide stories (editorial/state.json) point at a
   News On AIR item or at a paper listed in data-inputs/state_sources.json, and always keep their text.
2. The quote is really in that item's text, or in the official text named by quote_file, kept
   under editorial/sources/ (scripts/fetch_quote_sources.py). The 25 October stories whose
   source is a PIB release are the one exception: PIB now refuses automated reads, so their
   text could not be kept. They passed this same check at the 22 October build, against the
   gathering's copy of the release, and editorial/verified_before.json records each quote's
   fingerprint. A story listed there passes only while its url and quote are unchanged.
3. Every number in the headline, body and meaning lines appears in the quote, the item title
   or the item date (for one row of a table: also over the table's own columns). No number of our own
   making gets through: no sums, differences, shares.
4. No party names, no politicians' names, no em dash, en dash or double dash.
5. A Telugu name that ends in a virama gets a ZWNJ before the suffix "లో" (warning only).

Usage: python3 scripts/check_editorial.py [slug ...]   (no slug: every file in editorial/)
Exit code 1 when any story fails, so the build can refuse to run on a bad file.
"""
import hashlib
import json
import os
import re
import sys
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent
ED = SITE / 'editorial'
POOL = ED / 'pool'
SOURCES = ED / 'sources'
BEFORE = ED / 'verified_before.json'
SEED = SITE.parent / 'backend' / 'seed' / 'district_happenings_seed.json'
AIR = SITE.parent / 'backend' / 'seed' / 'news_on_air.json'
STATE_SOURCES = SITE / 'data-inputs' / 'state_sources.json'
STATE = 'Andhra Pradesh'     # the district field of editorial/state.json
# The October gathering's raw folder, if an unpacked copy is on disk. Read only as a last resort.
GATHER = Path(os.environ.get('AP_GATHER', SITE.parent / 'gather/district_happenings'))
RAW = GATHER / 'raw'

TEXT_FIELDS = ('head_en', 'head_te', 'en', 'te', 'mean_en', 'mean_te', 'kicker_en', 'kicker_te')
REQUIRED = ('id', 'kicker_en', 'kicker_te', 'head_en', 'head_te', 'en', 'te', 'date', 'source_en', 'source_te', 'url', 'quote')
# Party names and dashes are refused anywhere in the text. Politicians' names are refused as
# whole words only, so a town such as Jangareddygudem is not caught by a surname.
BANNED = [
    'TDP', 'YSRCP', 'YSR Congress', 'Janasena', 'Jana Sena', 'BJP', 'Congress', 'Telugu Desam', 'Shri ', 'Smt', "Hon'ble",
    'తెలుగుదేశం', 'వైఎస్సార్‌సీపీ', 'వైఎస్ఆర్ కాంగ్రెస్', 'జనసేన', 'బీజేపీ', 'కాంగ్రెస్',
    '—', '–', '--',
]
NAMES_EN = re.compile(r'\b(Naidu|Chandrababu|Jagan|Pawan|Kalyan|Lokesh|Modi|Vaishnaw|Nadda|Rammohan|Reddy)\b', re.I)
NAMES_TE = ('నాయుడు', 'చంద్రబాబు', 'జగన్', 'పవన్', 'లోకేష్', 'మోదీ', 'రెడ్డి')


def banned_in(v: str) -> list[str]:
    hits = [b for b in BANNED if b.lower() in v.lower()]
    hits += [m.group(0) for m in NAMES_EN.finditer(v)]
    hits += [t for t in re.split(r'[\s,.:;()]+', v) if t.startswith(NAMES_TE)]
    return hits
NUM = re.compile(r'\d[\d,]*(?:\.\d+)?')


def norm(s: str) -> str:
    return re.sub(r'\s+', ' ', (s or '').replace('‌', '')).strip().lower()


def nums(s: str) -> set[str]:
    out = set()
    for m in NUM.findall(s or ''):
        v = m.replace(',', '').rstrip('.')
        if '.' in v:
            v = v.rstrip('0').rstrip('.') or '0'
        out.add(v.lstrip('0') or '0')
    return out


def quote_sha(url: str, quote: str) -> str:
    return hashlib.sha256(f'{url}\n{norm(quote)}'.encode()).hexdigest()


def source_text(quote_file: str) -> str | None:
    """The kept official text a quote_file names, or the October raw copy if one is on disk."""
    for base in (SOURCES, RAW):
        qf = (base / quote_file).resolve()
        if str(qf).startswith(str(base.resolve())) and qf.is_file():
            return qf.read_text(errors='ignore')
    return None


def check(slug: str, by_url: dict, before: dict) -> tuple[list[str], list[str]]:
    errs, warns = [], []
    f = ED / f'{slug}.json'
    if not f.exists():
        return [f'{slug}: no editorial file'], []
    doc = json.loads(f.read_text())
    pool = json.loads((POOL / f'{slug}.json').read_text())
    district = pool['district']
    if doc.get('district') != district:
        errs.append(f'{slug}: district field {doc.get("district")!r} is not {district!r}')
    ids = set()
    for st in doc.get('lead', []):
        sid = st.get('id', '?')
        tag = f'{slug}/{sid}'
        for k in REQUIRED:
            if not st.get(k):
                errs.append(f'{tag}: missing {k}')
        if sid in ids:
            errs.append(f'{tag}: duplicate id')
        ids.add(sid)
        # Several items can share one url (a listing page, one Lok Sabha answer with two tables),
        # so the quote may come from any item gathered for this district under that url.
        srcs = by_url.get((district, st.get('url')))
        if not srcs:
            errs.append(f'{tag}: url is not an item gathered for {district}')
            continue
        hay = ' '.join(norm(x.get('title', '') + ' ' + (x.get('summary') or '') + ' '
                            + ((x.get('meta') or {}).get('listing_description') or '')) for x in srcs)
        q = st.get('quote', '')
        if district == STATE and not st.get('quote_file'):
            errs.append(f'{tag}: a state-wide story keeps its official text; quote_file is missing')
        if norm(q) not in hay and st.get('quote_file'):
            text = source_text(st['quote_file'])
            if text is not None:
                hay += ' ' + norm(text)
        if norm(q) not in hay:
            kept = before.get(tag)
            if kept and kept == quote_sha(st.get('url', ''), q):
                warns.append(f'{tag}: quote checked at the 22 October 2026 build; its PIB source cannot be read again now')
            else:
                errs.append(f'{tag}: quote not found in the item text or in editorial/sources/{st.get("quote_file") or ""}')
        allowed = nums(q) | nums(st.get('date', ''))
        for x in srcs:
            allowed |= nums(x.get('title', '')) | nums(x.get('date', ''))
            # A quote that is one row of a table may name the years printed over its columns, and only where the row's
            # own numbers are the ones this reader stored for this district from that table.
            head = (x.get('meta') or {}).get('table_head')
            if head and nums(q) <= nums(x.get('summary') or ''):
                allowed |= nums(' '.join(head))
        allowed |= {str(int(x)) for x in (st.get('date') or '0-0-0').split('-') if x.isdigit()}
        for k in TEXT_FIELDS:
            v = st.get(k) or ''
            extra = nums(v) - allowed
            if extra:
                errs.append(f'{tag}: {k} has numbers not in the quote or title: {sorted(extra)}')
            for b in banned_in(v):
                errs.append(f'{tag}: {k} contains banned text {b!r}')
            if k.endswith('_te') or k == 'te':
                for m in re.finditer(r'(\S*[^ల\s])్లో', v):
                    warns.append(f'{tag}: {k} "{m.group(0)}" may need a ZWNJ before లో')
        for k in ('source_en', 'source_te'):
            for b in banned_in(st.get(k) or ''):
                errs.append(f'{tag}: {k} contains banned text {b!r}')
        if len(st.get('head_en', '')) > 90:
            warns.append(f'{tag}: English headline over 90 characters')
    n = len(doc.get('lead', []))
    if n == 0 and not doc.get('none_reason_en'):
        errs.append(f'{slug}: no lead stories and no none_reason_en')
    return errs, warns


def gathered() -> dict:
    """(district, url) -> the items gathered there. The one list of what a story may point at."""
    by_url: dict = {}
    for i in json.loads(SEED.read_text(encoding='utf-8'))['rows']:
        by_url.setdefault((i['district'], i['url']), []).append(i)
    for i in json.loads(AIR.read_text(encoding='utf-8'))['items']:
        for d in [*i['districts'], STATE]:
            by_url.setdefault((d, i['url']), []).append({'title': i['title'], 'date': i['date']})
    for i in json.loads(STATE_SOURCES.read_text(encoding='utf-8'))['items']:
        by_url.setdefault((STATE, i['url']), []).append({'title': i['title'], 'date': i['date']})
    return by_url


def main() -> int:
    by_url = gathered()
    before = json.loads(BEFORE.read_text())['quotes'] if BEFORE.exists() else {}
    # Every district has a pool file; editorial/ also holds standard.json and verified_before.json.
    slugs = sys.argv[1:] or sorted(p.stem for p in POOL.glob('*.json'))
    bad = 0
    for s in slugs:
        e, w = check(s, by_url, before)
        for x in w:
            print('warn ', x)
        for x in e:
            print('FAIL ', x)
        bad += len(e)
        if not e:
            print(f'ok    {s}')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
