"""
News On AIR, the Government of India's public broadcaster: every item whose headline names Andhra Pradesh.

PIB, the Centre's press office, answers our reader with 403, and that stands. News On AIR is the same
government's news service. Its robots.txt allows every reader and its site offers its posts as data
(WordPress, /wp-json/wp/v2/posts), so this reads it under our own name.

THE RULE, so that nobody chooses what is shown
    An item is kept when its headline names Andhra Pradesh or a place in it (app/constants/ap_places.py).
    Nothing else is asked: not the subject, not who is speaking. The page prints the headline as printed,
    with its date and a link. It is a news report from a government broadcaster, and the page says so.

Writes seed/news_on_air.json: headline, date, link and the districts named. The text of a report is not kept;
a lead story that quotes one keeps that one text under web/editorial/sources/ (its quote is checked there).

    python scripts/read_news_on_air.py            # read and report
    python scripts/read_news_on_air.py --write    # and add the new items; a stored item is never changed

It stops, and writes nothing, when the site answers with an error, when no item at all is returned, or when
an item is dated ahead of today.
"""
import argparse
import html
import json
import os
import re
import sys
import time
from datetime import date, datetime, timedelta, timezone

import httpx

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from app.constants.ap_places import find_places  # noqa: E402

SEED = os.path.join(ROOT, "seed", "news_on_air.json")
API = "https://www.newsonair.gov.in/wp-json/wp/v2/posts"
UA = "APFactCheckBot/1.0 (+https://apfactcheck.dheeco.com; independent citizen project)"
IST = timezone(timedelta(hours=5, minutes=30))
FIRST_DAY = "2026-07-01"          # the district papers' window starts here
OVERLAP_DAYS = 10                 # a late or renamed item is still met
# The site's search looks in headline and text. These words between them reach every item whose headline can
# name the state: its name, and its best known places. The rule above then decides on the headline alone.
ASK = ("Andhra", "Visakhapatnam", "Vizag", "Vijayawada", "Amaravati", "Tirupati", "Tirumala", "Polavaram", "Guntur", "Mangalagiri",
       "Kurnool", "Nellore", "Kakinada", "Rajahmundry", "Srikakulam", "Kadapa", "Anantapur", "Eluru", "Ongole", "Sriharikota")
STATE = re.compile(r"\bAndhra\b", re.I)


def clean(t: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", t))).strip()


def keep(title: str) -> list[str] | None:
    """The districts a headline names; an empty list when it names only the state; None when it names neither."""
    places = find_places(title)
    if places:
        return sorted(places)
    return [] if STATE.search(title) else None


def read(since: str, get, pause=time.sleep) -> dict[int, dict]:
    found = {}
    for word in ASK:
        page = 1
        while True:
            r = get(API, params={"search": word, "after": f"{since}T00:00:00", "per_page": 100, "page": page,
                                 "orderby": "date", "_fields": "id,date,link,title"})
            r.raise_for_status()
            for p in r.json():
                title = clean(p["title"]["rendered"])
                d = keep(title)
                if d is not None:
                    found[p["id"]] = {"id": p["id"], "date": p["date"][:10], "title": title, "url": p["link"], "districts": d}
            if page >= int(r.headers.get("x-wp-totalpages") or 1):
                break
            page += 1
            pause(1)
        pause(1)
    return found


def merge(doc: dict, found: dict[int, dict], today: date) -> tuple[dict, int]:
    ahead = [x for x in found.values() if x["date"] > today.isoformat()]
    if ahead:
        raise RuntimeError(f"{ahead[0]['title'][:60]!r} is dated {ahead[0]['date']}, ahead of today")
    if not found:
        raise RuntimeError("no item came back at all; the search has changed or the site is down")
    have = {x["id"]: x for x in doc.get("items", [])}
    new = {k: v for k, v in found.items() if k not in have}
    items = sorted({**new, **have}.values(), key=lambda x: (x["date"], x["id"]), reverse=True)
    return {"about": "News On AIR (Akashvani News, Government of India): every item whose headline names Andhra Pradesh or a place in it. "
                     "Headlines as printed. Written by backend/scripts/read_news_on_air.py.",
            "from": FIRST_DAY, "read_on": today.isoformat(), "items": items}, len(new)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--write", action="store_true")
    a = ap.parse_args()
    today = datetime.now(IST).date()
    doc = json.load(open(SEED, encoding="utf-8")) if os.path.exists(SEED) else {}
    since = (date.fromisoformat(doc["read_on"]) - timedelta(days=OVERLAP_DAYS)).isoformat() if doc else FIRST_DAY
    with httpx.Client(headers={"User-Agent": UA}, timeout=60, follow_redirects=True) as c:
        try:
            out, new = merge(doc, read(max(since, FIRST_DAY), c.get), today)
        except (httpx.HTTPError, RuntimeError) as why:
            print("REFUSED:", why)
            return 2
    print(f"{new} new items since {since}; {len(out['items'])} kept, newest {out['items'][0]['date']}")
    for x in out["items"][:new][:25]:
        print("  ", x["date"], x["title"][:110], x["districts"])
    if a.write:
        with open(SEED, "w", encoding="utf-8") as fh:
            json.dump(out, fh, ensure_ascii=False, indent=1)
            fh.write("\n")
        print("wrote", os.path.relpath(SEED))
    return 0


if __name__ == "__main__":
    sys.exit(main())
