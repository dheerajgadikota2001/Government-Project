"""Keep the official text behind every lead-story quote in git, so the quote check never needs a lost folder.

A lead story's quote must be found in the official text it came from (scripts/check_editorial.py).
Until December 2026 that text lived only in the October gathering folder, which was never in git and
is gone. This script fetches, for each lead whose quote is not already in the item's own text in
backend/seed/district_happenings_seed.json, the official page or PDF again and keeps its text under
editorial/sources/<quote_file>, the same relative path the lead already names.

- Lok Sabha answers (sansad.in PDFs): pdftotext, trying -raw, the default and -layout, and keeping the
  first one whose text holds the quote. The mode is written in the file's first lines.
- World Bank papers (documents.worldbank.org PDFs): the same.
- Collectorate pages (S3WaaS): the page's main region as plain text.
- News On AIR reports: the headline and body as the site's own data feed gives them (its robots.txt allows it).
- PIB refuses automated readers (HTTP 403 from its edge network since November 2026). Those are not
  fetched another way; they are listed, and check_editorial falls back to editorial/verified_before.json.

A file is written only when its text holds the quote. Nothing is changed in the lead itself, except
that a quote_file ending in .html is given as .txt, because what is kept is text, not the page.

    python3 scripts/fetch_quote_sources.py            # report what is missing
    python3 scripts/fetch_quote_sources.py --write    # fetch and keep
"""
import argparse
import datetime
import hashlib
import html
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent
ED = SITE / 'editorial'
SRC = ED / 'sources'
SEED = SITE.parent / 'backend' / 'seed' / 'district_happenings_seed.json'
UA = 'APFactCheckBot/1.0 (+https://apfactcheck.dheeco.com; independent citizen project)'


def norm(s: str) -> str:
    return re.sub(r'\s+', ' ', (s or '').replace('‌', '')).strip().lower()


def item_text(rows: list) -> str:
    return ' '.join(norm(r['title'] + ' ' + (r.get('summary') or '') + ' ' + ((r.get('meta') or {}).get('listing_description') or '')) for r in rows)


def get(url: str, tries: int = 3) -> bytes:
    """The bytes at url. A dropped connection is tried again; an answer that says no (403, 404) is taken as given."""
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    for n in range(tries):
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                return r.read()
        except urllib.error.HTTPError:
            raise
        except OSError:
            if n == tries - 1:
                raise
            time.sleep(20 * (n + 1))
    raise AssertionError


def air_text(url: str) -> str:
    """One News On AIR report: its headline and body, from the site's own data feed."""
    slug = url.rstrip('/').split('/')[-1]
    got = json.loads(get(f'https://www.newsonair.gov.in/wp-json/wp/v2/posts?slug={slug}&_fields=date,title,content'))
    if len(got) != 1:
        raise ValueError(f'{len(got)} reports under this address')
    plain = lambda t: re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', t))).strip()
    return f"{plain(got[0]['title']['rendered'])}\n{got[0]['date'][:10]}\n{plain(got[0]['content']['rendered'])}"


def pdf_text(data: bytes, quotes: list[str]) -> tuple[str, str] | None:
    """The PDF's text in the fewest pdftotext modes that between them hold every quote.

    Leads that share one answer may have been quoted from different extractions (a table
    read across in one, down the columns in another), so a shared file keeps each mode a
    lead needs, one after the other, each under its own heading.
    """
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / 'a.pdf'
        p.write_bytes(data)
        texts = {}
        for mode in (('-raw',), (), ('-layout',)):
            texts[mode] = subprocess.run(['pdftotext', *mode, str(p), '-'], capture_output=True, text=True).stdout
    used, left = [], list(quotes)
    for mode, text in texts.items():
        hit = [q for q in left if norm(q) in norm(text)]
        if hit:
            used.append(mode)
            left = [q for q in left if q not in hit]
    if left:
        return None
    name = lambda m: 'pdftotext ' + (' '.join(m) or '(default)')
    if len(used) == 1:
        return texts[used[0]], name(used[0])
    return '\n'.join(f'===== {name(m)} =====\n{texts[m]}' for m in used), ', '.join(name(m) for m in used)


def page_text(data: bytes) -> str:
    t = data.decode('utf-8', errors='ignore')
    a = t.find('id="SkipContent"')
    t = t[a:] if a >= 0 else t
    t = re.sub(r'<script.*?</script>|<style.*?</style>', ' ', t, flags=re.S)
    t = re.sub(r'<(br|/p|/li|/h\d|/div|/tr)[^>]*>', '\n', t)
    t = html.unescape(re.sub(r'<[^>]+>', ' ', t))
    t = re.sub(r'[ \t\xa0]+', ' ', t)
    return re.sub(r'\s*\n\s*', '\n', t).strip()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('--write', action='store_true')
    a = ap.parse_args()
    rows = json.loads(SEED.read_text())['rows']
    by_url: dict = {}
    for r in rows:
        by_url.setdefault((r['district'], r['url']), []).append(r)
    today = datetime.date.today().isoformat()
    todo: dict[str, list] = {}
    for f in sorted(ED.glob('*.json')):
        doc = json.loads(f.read_text())
        for st in doc.get('lead', []):
            if norm(st['quote']) in item_text(by_url.get((doc['district'], st['url']), [])):
                continue
            qf = st.get('quote_file')
            if qf and qf.endswith('.html'):
                qf = qf[:-5] + '.txt'
            if qf and (SRC / qf).exists() and norm(st['quote']) in norm((SRC / qf).read_text()):
                continue
            todo.setdefault(st['url'], []).append((f, st, qf))
    blocked, kept, failed = [], 0, []
    for url, leads in todo.items():
        if 'pib.gov.in' in url:
            blocked += [f'{f.stem}/{st["id"]}' for f, st, _ in leads]
            continue
        if not a.write:
            print('missing', url[:100], len(leads))
            continue
        air = 'newsonair.gov.in' in url
        try:
            data = air_text(url) if air else get(url)
        except Exception as e:  # noqa: BLE001
            failed.append(f'{url[:90]}: {type(e).__name__} {e}')
            continue
        time.sleep(2)
        # Every lead on this url, including ones already proven from an older copy of the file,
        # so rewriting a shared file never drops the text another lead needs.
        sharing = [st2['quote'] for f2 in sorted(ED.glob('*.json')) if (f2.parent / 'pool' / f2.name).exists()
                   for st2 in json.loads(f2.read_text()).get('lead', []) if st2.get('url') == url]
        pdf = url.lower().split('?')[0].endswith('.pdf')
        whole = pdf_text(data, sharing) if pdf else None
        for f, st, qf in leads:
            if pdf:
                got = whole or pdf_text(data, [st['quote']])
                text, how = got if got else (None, None)
            else:
                text, how = (data, "headline and body from the site's data feed") if air else (page_text(data), 'main region of the page as text')
                if norm(st['quote']) not in norm(text):
                    text = None
            if text is None:
                failed.append(f'{f.stem}/{st["id"]}: quote not in the text fetched again from {url[:80]}')
                continue
            if not qf:
                qf = 'pages/' + hashlib.sha256(url.encode()).hexdigest()[:16] + '.txt'
            out = SRC / qf
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_text(f'source: {url}\nread: {today} by scripts/fetch_quote_sources.py, {how}\n\n{text}\n')
            kept += 1
            if qf != st.get('quote_file'):
                doc = json.loads(f.read_text())
                for s2 in doc['lead']:
                    if s2['id'] == st['id']:
                        s2['quote_file'] = qf
                f.write_text(json.dumps(doc, ensure_ascii=False, indent=1))
    print(f'{kept} lead(s) given a kept source; {len(blocked)} lead(s) on PIB pages (PIB refuses automated reads)')
    for b in blocked:
        print('  pib', b)
    for x in failed:
        print('FAIL', x)
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
