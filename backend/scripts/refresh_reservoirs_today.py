"""
Bring the "reservoirs today" reading in seed/ap_facts/water.json up to today.

WHY THIS EXISTS
The district paper's water item and the water page read two series of the water seed:
reservoir_storage_today (each reservoir) and reservoir_group_totals_today (APWRIMS's own
group totals). Both were read once, on 21 October 2026, by the October gathering's
water/build.py, and the paper kept showing that day's storage. This script takes the same
reading again from the same official API and replaces those two series only. Every other
water series (rainfall for the monsoon window, snapshots, groundwater, tanks) is left as it is.

HOW A READING IS MADE, AND CHECKED
- One POST to APWRIMS wateraudit/data/component for today's date, the call the dashboard makes
  (water.json "refresh" records it). Points are built exactly as water/build.py built them in
  October: values copied as served, nothing added, divided or rounded.
- The same call is made a second time and every field must match (the October check). A
  reservoir that updated between the two reads makes the run stop; run it again a minute later.
- The storage of every reservoir present in both must agree with the separate map endpoint
  (reservoir/map/all) within 0.005 TMC, the map's rounding (the second October check).
- At least 120 reservoirs, the same names as the last reading give or take five, and no reading
  time after now. Any failure writes nothing.

    python scripts/refresh_reservoirs_today.py            # read, check, report
    python scripts/refresh_reservoirs_today.py --write    # read, check, write water.json
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import sys
import time

import httpx

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

WATER = os.path.join(ROOT, "seed", "ap_facts", "water.json")
IST = dt.timezone(dt.timedelta(hours=5, minutes=30))
API = "https://apwrims.ap.gov.in/api/"
UA = "APFactCheckBot/1.0 (+https://apfactcheck.dheeco.com; independent citizen project)"
SERIES = ("reservoir_storage_today", "reservoir_group_totals_today")
MIN_RESERVOIRS = 120
NAME_DRIFT = 5


def ist(ms):
    return None if ms is None else dt.datetime.fromtimestamp(ms / 1000, IST).strftime("%Y-%m-%d %H:%M IST")


def ist_date(ms):
    return dt.datetime.fromtimestamp(ms / 1000, IST).date()


def ymd(s):
    return f"{s[:4]}-{s[4:6]}-{s[6:8]}"


def resreq(d):
    return {"method": "POST", "body": {"data": {"page": "waterbalance", "component": "RESERVOIR", "period": "MONSOON",
            "view": "Admin", "locations": [], "locType": "State", "startDate": d, "endDate": d}}}


# ---------------------------------------------------------------- pure: the October build, unchanged

def reservoir_points(d: dict, today: str, sid: str) -> list[dict]:
    """water/build.py section 1, as written in October."""
    pts = []
    for cat in ("major", "medium", "outside_ap"):
        for r in d[cat]:
            m = r["reservoirDataMap"] or {}
            c = m.get("current") or {}
            p = m.get("previousYearCurrent") or {}
            vals = {
                "Design gross capacity (TMC)": r["totalCapacity1"],
                "FRL (m)": r["frl"],
                "Dead storage (TMC)": r["deadStorage"],
                "Current level (m)": c.get("totalLevelValue1"),
                "Percent of capacity filled (as served)": c.get("percTotStorage"),
                "Storage on same date last year (TMC)": p.get("totalStorage1"),
                "Level on same date last year (m)": p.get("totalLevelValue1"),
            }
            pts.append({"period": ymd(today), "as_on": ist(c.get("eventGenTs")), "source": sid,
                        "page_or_table": f"JSON key '{cat}', locationName '{r['locationName']}', reservoirDataMap.current / previousYearCurrent",
                        "name": r["locationName"], "district": r["locationDistrictName"], "basin": r["basin"],
                        "category_as_served": cat,
                        "value": c.get("totalStorage1"), "values": vals,
                        "last_year_as_on": ist(p.get("eventGenTs")),
                        "note": ("No current reading served for this reservoir." if c.get("totalStorage1") is None else
                                 (f'Stale: the "current" reading served is from {ist(c.get("eventGenTs"))}, not from the read date.'
                                  if c.get("eventGenTs") and ist_date(c["eventGenTs"]).isoformat() != ymd(today) else None))})
    return pts


def group_points(d: dict, today: str, sid: str) -> list[dict]:
    """water/build.py section 2, as written in October."""
    tp = []
    for cat in ("major", "medium", "outside_ap"):
        T = d["Total"][cat]
        m = T["reservoirDataMap"]
        tp.append({"period": ymd(today), "as_on": f"latest readings on {ymd(today)}", "source": sid,
                   "page_or_table": f"JSON key 'Total' -> '{cat}'", "name": cat,
                   "value": m["current"]["totalStorage1"],
                   "values": {"Total design capacity (TMC)": T["totalCapacity1"],
                              "Total dead storage (TMC)": T["deadStorage"],
                              "Total storage now (TMC)": m["current"]["totalStorage1"],
                              "Total storage yesterday (TMC)": (m.get("yesterday") or {}).get("totalStorage1"),
                              "Total storage at start of this water year, 1 June (TMC)": (m.get("currentMonsoonStart") or {}).get("totalStorage1"),
                              "Total storage same date last year (TMC)": (m.get("previousYearCurrent") or {}).get("totalStorage1")},
                   "note": f"Group total as served by the API. Reservoirs in group: {len(d[cat])}."})
    return tp


def problems(pts: list[dict], again: list[dict], old_names: set[str], map_values: dict[str, float], now: dt.datetime) -> list[str]:
    out = []
    if len(pts) < MIN_RESERVOIRS:
        out.append(f"only {len(pts)} reservoirs served (at least {MIN_RESERVOIRS} expected)")
    names = {p["name"] for p in pts}
    # APWRIMS adds reservoirs now and then (six since October); that is news, not a fault.
    # Many vanishing at once means the list changed shape.
    if len(old_names - names) > NAME_DRIFT:
        out.append(f"{len(old_names - names)} reservoirs no longer served, first {sorted(old_names - names)[:6]}")
    strip = lambda ps: [{k: v for k, v in p.items() if k != "source"} for p in ps]
    if strip(pts) != strip(again):
        diff = [p["name"] for p, q in zip(pts, again) if strip([p]) != strip([q])]
        out.append(f"second read differs for {diff[:5] or 'the list itself'}; read again in a minute")
    stamp = now.strftime("%Y-%m-%d %H:%M IST")
    out += [f"{p['name']}: reading time {p['as_on']} is after now" for p in pts if p["as_on"] and p["as_on"] > stamp]
    for p in pts:
        mv = map_values.get(p["name"])
        if mv is not None and p["value"] is not None and abs(mv - p["value"]) > 0.0051:
            out.append(f"{p['name']}: {p['value']} TMC here, {mv} on the map endpoint")
    return out


def map_storage(payload: dict) -> dict[str, float]:
    """Storage per reservoir from the reservoir/map/all popups, which show it rounded ("2.93 TMC").

    The same reading of the popup that water/verify.py made in October.
    """
    out = {}
    for layer in payload.get("locationTypeLocationList") or []:
        for x in layer.get("locationList") or []:
            body = {e["label"]: e["value"] for e in (x.get("popupData") or {}).get("body") or [] if e.get("type") == "text"}
            shown = body.get("Current Storage")
            if shown:
                try:
                    out[x["locationData"]["displayName"]] = float(str(shown).replace(" TMC", ""))
                except ValueError:
                    pass
    return out


# ---------------------------------------------------------------- main

def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--write", action="store_true")
    a = ap.parse_args()
    now = dt.datetime.now(IST)
    with open(WATER, encoding="utf-8") as fh:
        water = json.load(fh)
    cur = {s["id"]: s for s in water["series"]}
    old_names = {p["name"] for p in cur["reservoir_storage_today"]["points"]}
    sid = cur["reservoir_storage_today"]["points"][0]["source"]
    others = {p["source"] for s in water["series"] if s["id"] not in SERIES for p in s["points"]}
    if sid in others:
        print(f"source {sid} is also used by other series; refusing to replace it")
        return 2

    with httpx.Client(headers={"User-Agent": UA}, timeout=120) as c:
        # The reading for a day fills in through the morning. Asked before then, today's call
        # serves yesterday's readings marked stale, so the day read is the newest one whose
        # readings are mostly its own.
        for back in (0, 1, 2):
            today = (now - dt.timedelta(days=back)).strftime("%Y%m%d")
            body = resreq(today)["body"]
            r1 = c.post(API + "wateraudit/data/component", json=body)
            r1.raise_for_status()
            first = reservoir_points(r1.json(), today, sid)
            own = sum(1 for p in first if (p["as_on"] or "")[:10] == ymd(today))
            if own * 2 > len(first):
                break
            time.sleep(2)
        else:
            print("no day in the last three has most reservoirs read on that day; nothing written")
            return 2
        time.sleep(3)
        r2 = c.post(API + "wateraudit/data/component", json=body)
        r2.raise_for_status()
        time.sleep(2)
        rm = c.get(API + "reservoir/map/all")
        rm.raise_for_status()
    d1, d2 = r1.json(), r2.json()
    pts, again = reservoir_points(d1, today, sid), reservoir_points(d2, today, sid)
    groups = group_points(d1, today, sid)
    mapped = map_storage(rm.json())
    bad = problems(pts, again, old_names, mapped, now)
    both = sum(1 for p in pts if p["name"] in mapped and p["value"] is not None)
    stale = sum(1 for p in pts if p["note"] and p["note"].startswith("Stale"))
    print(f"{len(pts)} reservoirs read for {ymd(today)}; second read compared field by field; "
          f"{both} compared with the map endpoint; {stale} served an older reading (kept, marked stale)")
    added = sorted({p["name"] for p in pts} - old_names)
    if added:
        print(f"new in APWRIMS since the last reading ({len(added)}): {', '.join(added)}")
    for b in bad:
        print("CHECK", b)
    if bad:
        print("nothing written")
        return 2
    if not a.write:
        print("checks pass; nothing written (add --write)")
        return 0

    for s in water["series"]:
        if s["id"] == "reservoir_storage_today":
            s["points"] = pts
        elif s["id"] == "reservoir_group_totals_today":
            s["points"] = groups
    for s in water["sources"]:
        if s["id"] == sid:
            s.update({"title": f"APWRIMS reservoir water-audit component data (all reservoirs), date {ymd(today)}",
                      "read_on": ymd(today), "sha256": hashlib.sha256(r1.content).hexdigest(), "request": resreq(today)})
            s.pop("local_file", None)
    for ch in water.get("checks") or []:
        w = ch.get("what", "")
        if w.startswith("Reservoir today: storage, capacity"):
            ch.update(result="pass", how=f"Re-fetched wateraudit/data/component for {ymd(today)} a second time and compared "
                                         f"field by field (scripts/refresh_reservoirs_today.py). Mismatches: none")
        elif w.startswith("Reservoir today: storage agrees with the separate map endpoint"):
            ch.update(result="pass", how=f"Compared {both} reservoirs present in both on {ymd(today)}. Map shows the value "
                                         "rounded, so the check allows a rounding gap of 0.005. Differences: none")
    with open(WATER, "w", encoding="utf-8") as fh:
        json.dump(water, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"wrote {os.path.relpath(WATER)}: {', '.join(SERIES)} now read on {ymd(today)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
