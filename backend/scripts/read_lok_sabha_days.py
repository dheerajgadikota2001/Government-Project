"""
Read the Lok Sabha answers of the days since the last read, and add what they say about each district.

WHY THIS EXISTS
Answers are published on sansad.in the evening they are given. Until December 2026 we loaded a whole
session by hand after it ended (import_lok_sabha_session.py), so a reader waited weeks for a figure the
centre had already laid before Parliament. This reads the new days only, while the House is sitting.

WHAT IT READS
The public question list of one session (the call sansad.in's own page makes), then each day's answer PDFs,
one at a time. An answer is kept when its text names Andhra Pradesh or an AP place.

WHAT IT KEEPS, AND HOW EACH LINE IS CHECKED
1. District tables. A ruled table with a row for at least MIN_DISTRICTS of the 28 districts. The cells come
   from the table's own lines (pdfplumber). Every row is then found a second time in a different extraction
   of the same page (pdftotext -raw): the district's name followed by the same values in the same order. A row
   that is not found twice is dropped and named in the report, never guessed.
2. Sentences. A sentence of the ANSWER (never of the question) that names a place in one district, printed whole.
Every row then goes through prepare(), the same door as every other source, so the 28 districts, dates and
duplicates follow the same rules.

    python scripts/read_lok_sabha_days.py --session 9 --from 2026-12-21                # read and report
    python scripts/read_lok_sabha_days.py --session 9 --from 2026-12-21 --write        # add to the seed

Nothing already in the seed is changed. Exit 1 when an answer could not be read (it is listed; run again).
"""

from __future__ import annotations

import argparse
import collections
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from datetime import date, datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

SEED = os.path.join(ROOT, "seed", "district_happenings_seed.json")
LIST = "https://sansad.in/api_ls/question/qetFilteredQuestionsAns"
UA = "APFactCheckBot/1.0 (+https://apfactcheck.dheeco.com; independent citizen project)"
IST = timezone(timedelta(hours=5, minutes=30))
MIN_DISTRICTS = 20
MOST_NAMED = 8               # a sentence that names more districts than this is a list, not news about one of them
BLANK = "(blank)"
SESSIONS = {8: "Monsoon 2026", 9: "Winter 2026"}

# How ministries spell the 28 districts. Longest first, so "Alluri Sitharama Raju" is not cut short.
SPELL = {
    "Alluri Sitharama Raju": ["Alluri Sitharama Raju", "Alluri Sitarama Raju", "Alluri Seetharama Raju", "ASR"],
    "Anakapalli": ["Anakapalli", "Anakapalle"],
    "Ananthapuramu": ["Ananthapuramu", "Ananthapur", "Anantapuramu", "Anantapur"],
    "Annamayya": ["Annamayya"],
    "Bapatla": ["Bapatla"],
    "Chittoor": ["Chittoor"],
    "Dr. B.R. Ambedkar Konaseema": ["Dr. B.R. Ambedkar Konaseema", "Dr. B. R. Ambedkar Konaseema", "Dr B R Ambedkar Konaseema",
                                    "Dr. BR Ambedkar Konaseema", "B.R. Ambedkar Konaseema", "Ambedkar Konaseema", "Konaseema"],
    "East Godavari": ["East Godavari"],
    "Eluru": ["Eluru"],
    "Guntur": ["Guntur"],
    "Kakinada": ["Kakinada"],
    "Krishna": ["Krishna"],
    "Kurnool": ["Kurnool"],
    "Markapuram": ["Markapuram"],
    "Nandyal": ["Nandyal"],
    "NTR": ["NTR", "N.T.R", "N T R"],
    "Palnadu": ["Palnadu"],
    "Parvathipuram Manyam": ["Parvathipuram Manyam", "Parvathipuram-Manyam", "Parvathipuram"],
    "Polavaram": ["Polavaram"],
    "Prakasam": ["Prakasam", "Prakasham"],
    "Sri Potti Sriramulu Nellore": ["Sri Potti Sriramulu Nellore", "SPSR Nellore", "SPS Nellore", "S.P.S. Nellore", "Nellore"],
    "Sri Sathya Sai": ["Sri Sathya Sai", "Sri Satya Sai", "Sathya Sai"],
    "Srikakulam": ["Srikakulam"],
    "Tirupati": ["Tirupati", "Tirupathi"],
    "Visakhapatnam": ["Visakhapatnam", "Visakhapatanam", "Vishakhapatnam"],
    "Vizianagaram": ["Vizianagaram"],
    "West Godavari": ["West Godavari"],
    "YSR Kadapa": ["YSR Kadapa", "Y.S.R. Kadapa", "Y.S.R Kadapa", "Y.S.R.", "Y.S.R", "YSR", "Kadapa"],
}
_KEY = {re.sub(r"[^a-z]", "", s.lower()): d for d, ss in SPELL.items() for s in ss}
VALUE = re.compile(r"^-?[\d,]+(?:\.\d+)?%?$|^(?:NA|N/A|Nil|-|--)$", re.IGNORECASE)


# ---------------------------------------------------------------- pure parts (tested without network)

def district_of(cell: str | None) -> str | None:
    """The district a table cell names, or None. The cell must be the name and nothing else."""
    # "Eluru (West Godavari)": the office's old district in brackets is not the name.
    return _KEY.get(re.sub(r"[^a-z]", "", re.sub(r"\bdistrict\b|\([^)]*\)", "", (cell or "").lower())))


def tidy(s: str | None) -> str:
    return re.sub(r"\s+", " ", s or "").strip()


def rows_of(table: list[list[str | None]]) -> tuple[list[str], dict[str, list[str]]]:
    """Header lines and {district: values as printed} from one ruled table."""
    head, out = [], {}
    for raw in table:
        cells = [tidy(c) for c in raw]
        at = next((i for i, c in enumerate(cells[:3]) if district_of(c)), None)
        if at is None:
            if not out and any(cells):
                head.append(" | ".join(c for c in cells if c))
            continue
        # None is a cell another cell spans; "" is a cell the ministry left empty. An empty one keeps its
        # place, or the 2026-27 figure would be read as 2021-22's.
        vals = [tidy(c) or BLANK for c in raw[at + 1:] if c is not None]
        d = district_of(cells[at])
        if all(v == BLANK for v in vals):
            continue
        if all(v == BLANK or VALUE.match(v) for v in vals) and d not in out:
            out[d] = vals
        elif vals and d not in out:                       # a table of words: kept only if short
            out[d] = vals if sum(len(v) for v in vals) <= 200 else []
    return head, {d: v for d, v in out.items() if v}


def found_again(district: str, vals: list[str], raw_text: str) -> bool:
    """The same name followed by the same values in the same order, in the second extraction."""
    flat = tidy(raw_text)
    tail = r"\s+".join(re.escape(tidy(v)).replace(r"\ ", r"\s+") for v in vals if v != BLANK)
    for s in SPELL[district]:
        name = r"[\s\d.\-]*".join(re.escape(w) for w in re.split(r"[\s\-]+", s))
        if re.search(r"(?<![A-Za-z])" + name + r"(?:\s+[A-Za-z.()]+){0,2}\s+" + tail + r"(?![\d.])", flat, re.IGNORECASE):
            return True
    return False


_HEADING = re.compile(r"^\s*(?:THE\s+)?(?:HON.?BLE\s+)?MINISTER\b.*|^\s*[(\[]?\s*(?:SHRI|SMT|DR|SUSHRI|KUM)\b.*[)\]]?\s*$|^[^a-z]*$")


def answer_part(text: str) -> str:
    """The answer, without the member's question above it or the minister's name and office."""
    m = re.search(r"\n\s*(?:A\s*N\s*S\s*W\s*E\s*R|REPLY)\b[^\n]*\n", text, re.IGNORECASE)
    if not m:
        return ""
    lines = text[m.end():].split("\n")
    while lines and _HEADING.match(lines[0]) and not re.match(r"\s*\(?a\)", lines[0]):
        lines.pop(0)
    return "\n".join(lines)


def squeeze(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", s.lower())


def sentences(text: str) -> list[str]:
    body = re.split(r"\n\s*(?:ANNEXURE|Annexure|APPENDIX)\b", text)[0]
    flat = tidy(re.sub(r"\n\s*Page \d+ of \d+\s*\n", "\n", body))
    flat = re.sub(r"\b(Dr|Sri|Shri|Smt|No|Nos|Rs|viz|St|Mr|Ms|Hon|Govt)\.(?=\s)", "\\1\u2024", flat)   # these dots end no sentence
    parts = (re.sub(r"\s*\*[\s*]*$", "", x).replace("\u2024", ".").strip() for x in re.split(r"(?<=[a-z\d)%][.;])\s+(?=[A-Z(])", flat))
    return [x for x in parts if x]


def number(v: str):
    t = v.replace(",", "").rstrip("%")
    try:
        return float(t) if "." in t else int(t)
    except ValueError:
        return None


def title_above(text: str) -> str:
    """The table's own title. The annexure heading over it, all capitals with the member's name, is not one."""
    keep = [x for x in text.split("\n") if sum(c.islower() for c in x) > 2 or not re.search(r"[A-Z]{4}", x)]
    return tidy(" ".join(keep))


# ---------------------------------------------------------------- one answer

def read_answer(q: dict, pdf: str, session: str) -> tuple[list[dict], list[str]]:
    import pdfplumber

    from app.constants.ap_places import find_places

    layout = subprocess.run(["pdftotext", "-layout", pdf, "-"], capture_output=True).stdout.decode("utf-8", "replace")
    raw = subprocess.run(["pdftotext", "-raw", pdf, "-"], capture_output=True).stdout.decode("utf-8", "replace")
    if not re.search(r"Andhra", layout) and not find_places(layout):
        return [], []
    kind = q["type"].title()
    title = f"{kind} Q.No.{q['quesNo']}: {tidy(q['subjects'])}"
    day = datetime.strptime(q["date"], "%d.%m.%Y").date()
    base = {"source_kind": "lok_sabha", "category": "parliament answer", "title": title, "date": day,
            "url": q["questionsFilePath"], "file_url": q["questionsFilePath"]}
    out, notes, done = [], [], set()

    tables = []                               # (width, head, rows): a table cut by a page break is joined again
    with pdfplumber.open(pdf) as doc:
        for n, page in enumerate(doc.pages):
            for t in page.find_tables():
                head, rows = rows_of(t.extract())
                if not rows:
                    continue
                w = collections.Counter(len(v) for v in rows.values()).most_common(1)[0][0]
                above = title_above(page.crop((0, max(0, t.bbox[1] - 90), page.width, max(1, t.bbox[1]))).extract_text() or "")
                if tables and tables[-1][3] == n - 1 and tables[-1][0] == w and not set(rows) & set(tables[-1][2]):
                    tables[-1][2].update(rows)
                    tables[-1][3] = n
                else:
                    tables.append([w, ([above] if above else []) + head, dict(rows), n])
    many = [t for t in tables if len(t[2]) >= MIN_DISTRICTS]
    for k, (w, head, rows, _) in enumerate(many):
        lost = [d for d, v in rows.items() if not found_again(d, v, raw)]
        if len(lost) * 4 > len(rows):
            notes.append(f"{title}: table {k + 1} dropped, {len(lost)} of {len(rows)} rows not found twice")
            continue
        for d, v in rows.items():
            if d in lost:
                notes.append(f"{title}: {d} row not found twice, left out")
                continue
            head_text = " | ".join(head)[:420]
            out.append({**base, "district": d,
                        "title": title if len(many) == 1 else f"{title} (table {k + 1})",
                        "summary": f"District row as printed: '{d}: {' | '.join(v)}'. Table header lines as printed: {head_text}",
                        "figures": [{"label": f"value {i + 1} in the district row (see header)", "value": number(x),
                                     "unit": "as printed", "as_printed": x} for i, x in enumerate(v) if number(x) is not None],
                        "meta": {"ministry": q["ministry"], "question_no": str(q["quesNo"]), "question_type": q["type"],
                                 "session": session, "map": str(len(rows)), "table_head": head,
                                 "check": {"row": "pass: values re-found in order by pdftotext -raw"}}})
            done.add(d)

    # Read in the PDF's own order, then proved whole in another extraction: a sentence whose words come out
    # in a different order there was scrambled by the page's layout, and is left out.
    proofs = [squeeze(layout), squeeze(" ".join(pg.extract_text() or "" for pg in pdfplumber.open(pdf).pages))]
    for s in sentences(answer_part(raw)):
        hits = find_places(s)
        if not hits or len(hits) > MOST_NAMED or len(s) > 700:
            continue
        for d, places in hits.items():
            if d in done:
                continue
            if not any(squeeze(s) in t for t in proofs):
                notes.append(f"{title}: sentence naming {places[0]} not found twice, left out")
                continue
            done.add(d)
            out.append({**base, "district": d, "summary": f"Answer text as printed: '{s}'", "figures": [],
                        "meta": {"ministry": q["ministry"], "question_no": str(q["quesNo"]), "question_type": q["type"],
                                 "session": session, "places_as_printed": places,
                                 "check": {"named": "pass: whole sentence re-found in a second extraction"}}})
    return out, notes


# ---------------------------------------------------------------- the network

def question_list(client, session: int, since: date, until: date) -> list[dict]:
    rows, page = [], 1
    while True:
        r = client.get(LIST, params={"loksabhaNo": 18, "sessionNumber": session, "pageNo": page, "locale": "en", "pageSize": 200})
        r.raise_for_status()
        d = r.json()
        d = d[0] if isinstance(d, list) else d
        got = d.get("listOfQuestions") or []
        rows += got
        # Newest first: stop once a whole page is older than the first day wanted.
        old = [q for q in got if datetime.strptime(q["date"], "%d.%m.%Y").date() < since]
        if len(got) < 200 or len(old) == len(got):
            break
        page += 1
        time.sleep(1.5)
    return [q for q in rows if since <= datetime.strptime(q["date"], "%d.%m.%Y").date() <= until]


def fetch(client, url: str, path: str) -> str | None:
    if os.path.exists(path) and os.path.getsize(path) > 1000:
        return None
    why = "no answer"
    for i in range(4):
        try:
            r = client.get(url)
            if r.status_code == 200 and r.content[:4] == b"%PDF":
                with open(path, "wb") as fh:
                    fh.write(r.content)
                return None
            why = f"HTTP {r.status_code}"
        except Exception as e:                     # noqa: BLE001
            why = type(e).__name__
        time.sleep(2 + 3 * i)
    return why


def main() -> int:
    import httpx

    from app.services.district_happenings import prepare_many
    from scripts.refresh_district_happenings import as_stored, merge

    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--session", type=int, required=True)
    ap.add_argument("--from", dest="since", required=True)
    ap.add_argument("--to", dest="until")
    ap.add_argument("--cache", default=os.path.join(tempfile.gettempdir(), "apfc-lok-sabha"))
    ap.add_argument("--save", help="keep the rows read in this file")
    ap.add_argument("--write", action="store_true")
    a = ap.parse_args()
    today = datetime.now(IST).date()
    since = date.fromisoformat(a.since)
    until = date.fromisoformat(a.until) if a.until else today
    os.makedirs(a.cache, exist_ok=True)
    session = SESSIONS.get(a.session, f"Session {a.session}")

    rows, notes, unread = [], [], []
    with httpx.Client(headers={"User-Agent": UA}, timeout=90, follow_redirects=True) as c:
        qs = question_list(c, a.session, since, until)
        print(f"{session}: {len(qs)} answers from {since} to {until}")
        for q in qs:
            url = q.get("questionsFilePath")
            if not url:
                unread.append(f"Q{q['quesNo']}: no file yet")
                continue
            pdf = os.path.join(a.cache, url.split("?")[0].rsplit("/", 1)[-1])
            fresh = not os.path.exists(pdf)
            if why := fetch(c, url, pdf):
                unread.append(f"Q{q['quesNo']}: {why}")
                continue
            got, said = read_answer(q, pdf, session)
            rows += got
            notes += said
            if fresh:
                time.sleep(1)
    prepared, refused = prepare_many(rows)
    by_q = collections.Counter(r["title"] for r in prepared)
    print(f"{len(prepared)} district rows from {len(by_q)} answers")
    for t, n in by_q.most_common(60):
        print(f"  {n:3} {t[:110]}")
    for line in notes + refused:
        print("LEFT OUT", line[:170])
    for line in unread:
        print("NOT READ", line)
    if a.save:
        with open(a.save, "w", encoding="utf-8") as fh:
            json.dump([{**r, "date": r["date"].isoformat()} for r in prepared], fh, ensure_ascii=False, indent=1, default=str)
    if a.write:
        with open(SEED, encoding="utf-8") as fh:
            doc = json.load(fh)
        added, again = merge(doc["rows"], [as_stored(r, today) for r in prepared])
        doc["rows"] += sorted(added, key=lambda r: (r["date"], r["district"], r["title"]))
        days = sorted({q["date"] for q in qs}, key=lambda s: datetime.strptime(s, "%d.%m.%Y"))
        if not unread and days:
            doc.setdefault("reads", {})["Lok Sabha"] = datetime.strptime(days[-1], "%d.%m.%Y").date().isoformat()
        with open(SEED, "w", encoding="utf-8") as fh:
            json.dump(doc, fh, ensure_ascii=False, indent=0)
        print(f"seed: {len(added)} rows added, {again} already there")
    return 1 if unread else 0


if __name__ == "__main__":
    sys.exit(main())
