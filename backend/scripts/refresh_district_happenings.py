"""
Bring the district happenings store up to today: all 28 collectorate sites and PIB.

WHY THIS EXISTS
The district papers and the /news page are built from seed/district_happenings_seed.json.
That file was written once, from the October 2026 gathering, and the papers sat at
21 October for seven weeks while the sites kept posting. The daily scrapers read the
same sources, but they write to the database and the static site never reads it. This
script runs those same readers (DistrictNoticesScraper.read_district, the PIB listing
and release parsers) with no database, and adds what they find to the seed. The next
site build carries it.

WHAT IT READS
- Each collectorate site, from the day it was last read in full minus OVERLAP_DAYS,
  to today. The overlap catches notices a site posts late with an earlier date.
- PIB Vijayawada (every release) and PIB Delhi (titles naming Andhra Pradesh or an AP
  place), month by month over the same span. A release already in the store is not
  fetched again; releases do not change after they are posted.
- Lok Sabha answers are not read here. They come once per session through
  import_lok_sabha_session.py, because every table row has to be re-found by hand.

THE RULES A ROW MEETS
Every row goes through prepare(), the same door the scrapers and the seed builder use:
one of the 28 districts, real dates, voter rolls refused, personal lists cut to a title
and a link. Then:
- A district that reads nothing for a span in which the store already holds notices is
  refused: its page changed, it did not go quiet. So is a row dated more than two days
  ahead. A PIB Vijayawada month that comes back empty is refused the same way.
- If a third or more of the district sites cannot be read, nothing is written at all.
- A row already in the store, by (url, title) or by (date, title ignoring spacing and
  case), is left exactly as it is. First seen wins, as in upsert(). Nothing is deleted.
- A district that was refused, blocked or down keeps its old "last read" date, so the
  next run reads its whole gap again instead of skipping it.

THE STORE KEEPS ITS OWN HISTORY
reads: the last day each source (each district, and "PIB") was read in full.
refreshes: one line per written run: when, the span, what was added, what was refused.
window.to: the day of the last full run; no row after it is shown. Each paper prints its
own district's "last read" date and PIB's, so neither can claim a day it was not read.

    python scripts/refresh_district_happenings.py                     # read and report, write nothing
    python scripts/refresh_district_happenings.py --save reads.json   # also keep what was read
    python scripts/refresh_district_happenings.py --from reads.json --write   # write a reviewed read
    python scripts/refresh_district_happenings.py --write             # read, check, write in one go
    python scripts/refresh_district_happenings.py --only Eluru,PIB    # a part run, for a test

Exit code 0 when the run was clean, 1 when anything was refused, blocked or down (the
rest is still written with --write), 2 when the run was refused as a whole.
"""

from __future__ import annotations

import argparse
import asyncio
import collections
import json
import os
import sys
from datetime import date, datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

SEED = os.path.join(ROOT, "seed", "district_happenings_seed.json")
IST = timezone(timedelta(hours=5, minutes=30))
OVERLAP_DAYS = 21
PARALLEL_SITES = 6
RETRY_PAUSES = (60, 240)     # seconds before each second look at a site that dropped the connection
PIB_KEY = "PIB"


# ---------------------------------------------------------------- pure parts (tested without network)

def norm_title(t: str) -> str:
    from app.services.district_happenings import norm_title as nt
    return nt(t)


def last_reads(doc: dict, districts: list[str]) -> dict[str, str]:
    """When each source was last read in full. A store from before this script used its window end."""
    base = doc.get("window", {}).get("to") or "2026-10-21"
    have = doc.get("reads") or {}
    return {k: have.get(k, base) for k in [*districts, PIB_KEY]}


def read_from(last: str) -> date:
    return date.fromisoformat(last) - timedelta(days=OVERLAP_DAYS)


def months_between(start: date, end: date) -> list[tuple[int, int]]:
    out, y, m = [], start.year, start.month
    while (y, m) <= (end.year, end.month):
        out.append((y, m))
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def known_in_span(rows: list[dict], district: str, start: date) -> int:
    """Stored notices from the span that this reader could have seen again.

    The October gathering also read the home page widget, What's New and the documents
    list. A notice found only there cannot be read again here, so counting it would
    refuse a district for being quiet on a page we never read.
    """
    from app.scrapers.district_notices import read_by_reader

    s = start.isoformat()
    return sum(1 for r in rows if r["district"] == district and r["source_kind"] == "district_site"
               and r["date"] >= s and read_by_reader(district, (r.get("meta") or {}).get("listed_at", "")))


def as_stored(row: dict, today: date) -> dict:
    """A prepare()d row in the shape the seed file keeps (ISO dates, when it was first seen)."""
    out = dict(row)
    out["date"] = row["date"].isoformat() if isinstance(row["date"], date) else row["date"]
    de = row.get("date_end")
    out["date_end"] = de.isoformat() if isinstance(de, date) else de
    out["meta"] = {"read_on": today.isoformat(), **(row.get("meta") or {})}
    out["first_seen_at"] = f"{today.isoformat()}T00:00:00+05:30"
    return out


def merge(existing: list[dict], new: list[dict]) -> tuple[list[dict], int]:
    """Rows of `new` not already in `existing`, and how many were seen again.

    The same two tests upsert() uses, so the seed and the database agree on what a
    duplicate is: (district, source, url, title), or (district, source, date, title
    with spacing and case ignored). The second catches a notice whose link changed
    between the archive view and the current list.
    """
    by_key = {(r["district"], r["source_kind"], r["url"], r["title"]) for r in existing}
    by_title = {(r["district"], r["source_kind"], r["date"], norm_title(r["title"])) for r in existing}
    added, again = [], 0
    for r in new:
        k1 = (r["district"], r["source_kind"], r["url"], r["title"])
        k2 = (r["district"], r["source_kind"], r["date"], norm_title(r["title"]))
        if k1 in by_key or k2 in by_title:
            again += 1
            continue
        by_key.add(k1)
        by_title.add(k2)
        added.append(r)
    return added, again


def apply(doc: dict, results: dict, today: date, districts: list[str], only: set[str] | None) -> tuple[dict, dict]:
    """The new store and a report. Pure: results carry what the readers returned.

    results[source] = {"status": "ok" | "refused" | "blocked" | "down", "why": str,
                       "from": ISO date, "rows": [stored rows], "left_out": [str]}
    """
    rows = list(doc["rows"])
    reads = last_reads(doc, districts)
    report = {"on": today.isoformat(), "sources": {}, "added": collections.Counter(), "left_out": []}
    lost = [s for s in districts if s in results and results[s]["status"] in ("blocked", "down")]
    full_run = only is None
    if full_run and len(lost) * 3 >= len(districts):
        raise RuntimeError(f"{len(lost)} of {len(districts)} district sites could not be read "
                           f"({', '.join(lost[:5])}); nothing written")
    for src in [*districts, PIB_KEY]:
        res = results.get(src)
        if res is None:
            continue
        line = {"status": res["status"], "from": res.get("from"), "read": len(res.get("rows") or []), "new": 0, "again": 0}
        if res.get("why"):
            line["why"] = res["why"]
        if res["status"] == "ok":
            added, again = merge(rows, res["rows"])
            rows += sorted(added, key=lambda r: (r["date"], r["district"], r["source_kind"], r["title"]))
            line["new"], line["again"] = len(added), again
            for r in added:
                report["added"][r["source_kind"]] += 1
            line["newest"] = max((r["date"] for r in res["rows"]), default=None)
            reads[src] = today.isoformat()
        report["left_out"] += res.get("left_out") or []
        report["sources"][src] = line

    new_doc = dict(doc)
    new_doc["rows"] = rows
    new_doc["reads"] = {**(doc.get("reads") or {}), **reads}     # Parliament's own date is kept (read_lok_sabha_days.py)
    lo = list(doc.get("left_out_election_material") or [])
    for x in report["left_out"]:
        if x not in lo:
            lo.append(x)
    new_doc["left_out_election_material"] = lo
    pib = results.get(PIB_KEY)
    if pib and pib["status"] == "ok" and pib.get("no_district"):
        # Releases read that named no AP district. Kept so the next run does not fetch them again.
        new_doc["pib_no_district"] = sorted(set(doc.get("pib_no_district") or []) | set(pib["no_district"]))
    if full_run:
        # window.to bounds the feed: no row after it is shown. Each paper prints its own
        # district's last read date and PIB's from `reads`, so a district that was down, or
        # PIB refusing us, never lets a paper claim a day it was not read.
        new_doc["window"] = {"from": doc["window"]["from"], "to": today.isoformat()}
        new_doc["about"] = (f"District happenings from {doc['window']['from']}: the October 2026 gathering, "
                            "then refresh_district_happenings.py runs (see refreshes). Titles, dates and "
                            "figures as printed. Personal lists are title and link only.")
        new_doc["refreshes"] = list(doc.get("refreshes") or []) + [{
            "on": today.isoformat(), "window_to": new_doc["window"]["to"],
            "added": dict(report["added"]),
            "not_read": {s: v["status"] + (f": {v['why']}" if v.get("why") else "")
                         for s, v in report["sources"].items() if v["status"] != "ok"},
        }]
    return new_doc, report


def row_problems(rows: list[dict], today: date) -> list[str]:
    """Checks on the whole store before it is written. Any line here stops the write."""
    out = []
    keys = collections.Counter((r["district"], r["source_kind"], r["url"], r["title"]) for r in rows)
    out += [f"duplicate key: {k[0]} | {k[1]} | {k[3][:60]!r}" for k, n in keys.items() if n > 1]
    for r in rows:
        if r["date"] > (today + timedelta(days=2)).isoformat():
            out.append(f"dated ahead: {r['district']} {r['date']} {r['title'][:60]!r}")
        if r.get("personal_list") and (r.get("summary") or r.get("figures") or r.get("file_url")):
            out.append(f"personal list keeps content: {r['district']} {r['title'][:60]!r}")
    return out


# ---------------------------------------------------------------- reading (network)

async def read_districts(doc: dict, today: date, names: list[str]) -> dict:
    import httpx

    from app.scrapers.district_notices import DISTRICT_HOSTS, DistrictNoticesScraper, SourceBlocked, check_district
    from app.scrapers.sanity import SanityAbort
    from app.services.district_happenings import RowRefused, prepare

    reads = last_reads(doc, list(DISTRICT_HOSTS))
    out = {}
    gate = asyncio.Semaphore(PARALLEL_SITES)

    async def one(d: str) -> None:
        # One reader per district: every site is its own host, so reading six at once is
        # still one request at a time, two seconds apart, to each collectorate.
        start = read_from(reads[d])
        res = {"from": start.isoformat(), "rows": [], "left_out": []}
        s = DistrictNoticesScraper(today=today)
        s.window_start = start
        async with gate:
            try:
                raws = await s.read_district(d, DISTRICT_HOSTS[d])
                prepared = []
                for raw in raws:
                    try:
                        prepared.append(prepare(raw))
                    except RowRefused as why:
                        res["left_out"].append(f"{d} {raw.get('date')}: {str(raw.get('title'))[:80]} ({why})")
                check_district(d, prepared, today, known_in_span(doc["rows"], d, start))
                res["rows"] = [as_stored(r, today) for r in prepared]
                res["status"] = "ok"
            except SanityAbort as why:
                res.update(status="refused", why=str(why))
            except SourceBlocked as why:
                res.update(status="blocked", why=str(why))
            except (httpx.HTTPError, OSError) as why:
                res.update(status="down", why=f"{type(why).__name__}: {why}"[:200])
            except Exception as why:              # noqa: BLE001
                # A parser that broke on one site must not cost the other 27 their read.
                res.update(status="down", why=f"unexpected {type(why).__name__}: {why}"[:200])
            finally:
                await s.close()
        out[d] = res
        print(f"  {d:30} {res['status']:8} read {len(res['rows']):3} from {res['from']}", flush=True)

    await asyncio.gather(*(one(d) for d in names))
    for pause in RETRY_PAUSES:
        # Only a connection that dropped is tried again. A refusal, a block or an expired certificate is the
        # site's answer, and a parser that broke would break the same way.
        dropped = [d for d in names if out[d]["status"] == "down" and not out[d]["why"].startswith("unexpected")]
        if not dropped:
            break
        print(f"  {len(dropped)} dropped the connection; reading them again in {pause} s", flush=True)
        await asyncio.sleep(pause)
        await asyncio.gather(*(one(d) for d in dropped))
    return {d: out[d] for d in names}


async def read_pib(doc: dict, today: date, districts: list[str]) -> dict:
    from app.scrapers.pib_ap import REGIONS, RELEASE, PibApScraper, check_month, parse_release, release_rows, wanted
    from app.scrapers.sanity import SanityAbort
    from app.services.district_happenings import RowRefused, prepare

    start = read_from(last_reads(doc, districts)[PIB_KEY])
    known = {r["url"] for r in doc["rows"] if r["source_kind"] == "pib"} | set(doc.get("pib_no_district") or [])
    res = {"from": start.isoformat(), "rows": [], "left_out": [], "months": [], "no_district": []}
    s = PibApScraper(today=today)
    try:
        for reg in REGIONS:
            for y, m in months_between(start, today):
                listed = await s.listing(reg, y, m)
                check_month(reg, y, m, listed, today)
                fresh = [i for i in listed if wanted(i, reg) and RELEASE.format(prid=i["prid"]) not in known
                         and datetime.strptime(i["posted"], "%d %b %Y").date() >= start]
                n_rows = 0
                for item in fresh:
                    url = RELEASE.format(prid=item["prid"])
                    rel = parse_release((await s.fetch(url)).text)
                    known.add(url)
                    raws = release_rows(item, reg, rel)
                    if not raws:
                        res["no_district"].append(url)
                    for raw in raws:
                        try:
                            res["rows"].append(as_stored(prepare(raw), today))
                            n_rows += 1
                        except RowRefused as why:
                            res["left_out"].append(f"PIB {item['posted']}: {item['title'][:80]} ({why})")
                res["months"].append(f"{REGIONS[reg]} {y}-{m:02d}: {len(listed)} listed, {len(fresh)} new to read, {n_rows} district rows")
                print(f"  {res['months'][-1]}", flush=True)
        res["status"] = "ok"
    except SanityAbort as why:
        res.update(status="refused", why=str(why), rows=[], no_district=[])
    except Exception as why:                       # noqa: BLE001
        code = getattr(getattr(why, "response", None), "status_code", None)
        # 401 or 403 is PIB saying no (its edge network refuses automated readers). Reported
        # as blocked and never retried another way; the paper keeps showing PIB's last read date.
        status = "blocked" if code in (401, 403) else "down"
        res.update(status=status, why=f"HTTP {code} from PIB" if status == "blocked" else f"{type(why).__name__}: {why}"[:200],
                   rows=[], no_district=[])
    finally:
        await s.close()
    return res


async def read_all(doc: dict, today: date, only: set[str] | None) -> dict:
    from app.scrapers.district_notices import DISTRICT_HOSTS

    names = [d for d in DISTRICT_HOSTS if only is None or d in only]
    want_pib = only is None or PIB_KEY in only
    jobs = [read_districts(doc, today, names)]
    if want_pib:
        jobs.append(read_pib(doc, today, list(DISTRICT_HOSTS)))
    got = await asyncio.gather(*jobs)
    results = dict(got[0])
    if want_pib:
        results[PIB_KEY] = got[1]
    return results


# ---------------------------------------------------------------- report and main

def print_report(report: dict, results: dict) -> None:
    print("\nSOURCE                          STATUS    FROM        READ  NEW  AGAIN  NEWEST")
    for src, v in report["sources"].items():
        print(f"{src:31} {v['status']:9} {v.get('from') or '':11} {v['read']:4} {v['new']:4} {v['again']:6}  {v.get('newest') or ''}")
        if v.get("why"):
            print(f"{'':33}{v['why'][:160]}")
    for line in results.get(PIB_KEY, {}).get("months", []):
        print("  " + line)
    for x in report["left_out"]:
        print("left out by rule:", x)
    print("added:", dict(report["added"]) or "nothing")


def main() -> int:
    from app.scrapers.district_notices import DISTRICT_HOSTS

    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--write", action="store_true", help="write the seed (default: read and report only)")
    ap.add_argument("--only", help="comma-separated districts and/or PIB; a part run never moves the window")
    ap.add_argument("--save", help="keep what was read in this file, for review before --from ... --write")
    ap.add_argument("--from", dest="from_file", help="use a saved read instead of reading the sites again")
    ap.add_argument("--today", help="YYYY-MM-DD, for tests; default is today in India")
    a = ap.parse_args()

    today = date.fromisoformat(a.today) if a.today else datetime.now(IST).date()
    districts = list(DISTRICT_HOSTS)
    only = {x.strip() for x in a.only.split(",")} if a.only else None
    if only and (bad := only - set(districts) - {PIB_KEY}):
        print("not a district or PIB:", ", ".join(sorted(bad)))
        return 2
    with open(SEED, encoding="utf-8") as fh:
        doc = json.load(fh)

    if a.from_file:
        with open(a.from_file, encoding="utf-8") as fh:
            saved = json.load(fh)
        if saved["store_rows"] != len(doc["rows"]):
            print(f"the saved read was taken against {saved['store_rows']} stored rows; the store now has "
                  f"{len(doc['rows'])}. Read again.")
            return 2
        today, only, results = date.fromisoformat(saved["today"]), (set(saved["only"]) if saved["only"] else None), saved["results"]
    else:
        print(f"Reading {'all 28 district sites and PIB' if only is None else ', '.join(sorted(only))} up to {today}")
        results = asyncio.run(read_all(doc, today, only))
        if a.save:
            with open(a.save, "w", encoding="utf-8") as fh:
                json.dump({"today": today.isoformat(), "only": sorted(only) if only else None,
                           "store_rows": len(doc["rows"]), "results": results}, fh, ensure_ascii=False, indent=1)
            print("saved the read to", a.save)

    try:
        new_doc, report = apply(doc, results, today, districts, only)
    except RuntimeError as why:
        print("REFUSED:", why)
        return 2
    print_report(report, results)
    problems = row_problems(new_doc["rows"], today)
    for p in problems[:30]:
        print("GATE", p)
    if problems:
        print(f"{len(problems)} gate failure(s); nothing written")
        return 2
    if a.write:
        with open(SEED, "w", encoding="utf-8") as fh:
            json.dump(new_doc, fh, ensure_ascii=False, indent=0)
        print(f"wrote {os.path.relpath(SEED)}: {len(new_doc['rows'])} rows, window to {new_doc['window']['to']}")
    else:
        print("read only; nothing written (add --write)")
    behind = [s for s, v in report["sources"].items() if v["status"] != "ok"]
    return 1 if behind else 0


if __name__ == "__main__":
    sys.exit(main())
