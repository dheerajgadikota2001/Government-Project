"""
The refresh that keeps the district papers current (scripts/refresh_district_happenings.py).

What these tests hold it to, with no network:
- a notice already in the store is recognised by its link and title, or by its date and title
  when the site changed the link, and is never added twice or changed;
- a district that was refused, blocked or down keeps its old "last read" date, so the next run
  reads its whole gap again;
- a third of the sites down refuses the whole run; a part run never moves the window;
- a dropped connection is tried again after a pause; a site that says no is not;
- the sanity count only includes notices this reader could have seen again;
- the reader reads the extra listings the October gathering found (West Godavari's press
  releases under News, its English recruitment list, Prakasam's and Bapatla's variants);
- the store on disk keeps its own promises: no duplicate keys, nothing dated ahead of its
  window, personal lists bare, and every source has a last read date.
"""

import asyncio
import importlib.util
import json
import pathlib
from datetime import date

import httpx
import pytest

from app.scrapers import district_notices as dn

ROOT = pathlib.Path(__file__).parents[1]
SEED = ROOT / "seed" / "district_happenings_seed.json"
spec = importlib.util.spec_from_file_location("refresh", ROOT / "scripts" / "refresh_district_happenings.py")
rf = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rf)

DISTRICTS = list(dn.DISTRICT_HOSTS)
TODAY = date(2026, 12, 10)


def row(district="Eluru", title="Tender for spectacles", d="2026-11-20", url="https://eluru.ap.gov.in/notice/a/", kind="district_site", **kw):
    return {"district": district, "source_kind": kind, "category": "tender", "title": title, "date": d,
            "date_end": None, "url": url, "file_url": None, "summary": None, "figures": [],
            "meta": kw.pop("meta", {"listed_at": "https://eluru.ap.gov.in/past-notices/tenders?date_from=x"}),
            "personal_list": False, **kw}


def store(rows=None, reads=None):
    return {"about": "", "window": {"from": "2026-07-01", "to": "2026-10-21"}, "left_out_election_material": [],
            "rows": rows or [], **({"reads": reads} if reads else {})}


def ok(rows, frm="2026-09-30"):
    return {"status": "ok", "from": frm, "rows": rows, "left_out": []}


# ---------------------------------------------------------------- what counts as the same notice

def test_same_link_and_title_is_not_added_again():
    added, again = rf.merge([row()], [row()])
    assert added == [] and again == 1


def test_same_day_and_title_with_a_new_link_is_the_same_notice():
    # The archive view links a notice to its file; the October store linked its own page.
    added, again = rf.merge([row()], [row(title="TENDER  for spectacles", url="https://eluru.ap.gov.in/file.pdf")])
    assert added == [] and again == 1


def test_same_title_on_another_day_is_a_new_notice():
    # Two "Seniority list" notices on two days: each has its own day's archive link.
    added, _ = rf.merge([row()], [row(d="2026-11-27", url="https://eluru.ap.gov.in/notice/b/")])
    assert len(added) == 1


def test_one_notice_listed_twice_in_a_read_is_added_once():
    added, again = rf.merge([], [row(), row(url="https://eluru.ap.gov.in/other/")])
    assert len(added) == 1 and again == 1


def test_existing_rows_are_never_changed():
    old = row(summary="checked in October")
    doc, _ = rf.apply(store([old]), {"Eluru": ok([row(summary="fresh, unchecked")])}, TODAY, DISTRICTS, {"Eluru"})
    assert doc["rows"] == [old]


# ---------------------------------------------------------------- last read dates and the window

def test_a_full_run_moves_reads_and_window_only_for_sources_read():
    results = {d: ok([]) for d in DISTRICTS}
    results["Guntur"] = {"status": "blocked", "why": "TLS", "from": "2026-09-30", "rows": []}
    results["PIB"] = {"status": "blocked", "why": "HTTP 403 from PIB", "from": "2026-09-30", "rows": []}
    doc, report = rf.apply(store(), results, TODAY, DISTRICTS, None)
    assert doc["reads"]["Eluru"] == "2026-12-10"
    assert doc["reads"]["Guntur"] == "2026-10-21" and doc["reads"]["PIB"] == "2026-10-21"
    assert doc["window"]["to"] == "2026-12-10"
    assert doc["refreshes"][-1]["not_read"] == {"Guntur": "blocked: TLS", "PIB": "blocked: HTTP 403 from PIB"}


def test_a_refused_district_is_read_from_its_old_date_next_time():
    results = {d: ok([]) for d in DISTRICTS}
    results["Eluru"] = {"status": "refused", "why": "page changed", "from": "2026-09-30", "rows": []}
    doc, _ = rf.apply(store(), results, TODAY, DISTRICTS, None)
    assert rf.read_from(rf.last_reads(doc, DISTRICTS)["Eluru"]) == date(2026, 9, 30)


def test_a_third_of_the_sites_down_refuses_the_run():
    results = {d: ok([]) for d in DISTRICTS}
    for d in DISTRICTS[:10]:
        results[d] = {"status": "down", "why": "timeout", "from": "2026-09-30", "rows": []}
    with pytest.raises(RuntimeError, match="10 of 28"):
        rf.apply(store(), results, TODAY, DISTRICTS, None)


def test_a_part_run_never_moves_the_window():
    doc, _ = rf.apply(store(), {"Eluru": ok([row()])}, TODAY, DISTRICTS, {"Eluru"})
    assert doc["window"]["to"] == "2026-10-21" and "refreshes" not in doc
    assert doc["reads"]["Eluru"] == "2026-12-10" and doc["reads"]["Krishna"] == "2026-10-21"


def test_months_cover_the_overlap():
    assert rf.months_between(date(2026, 9, 30), TODAY) == [(2026, 9), (2026, 10), (2026, 11), (2026, 12)]
    assert rf.months_between(date(2026, 12, 1), date(2027, 1, 5)) == [(2026, 12), (2027, 1)]


# ---------------------------------------------------------------- the sanity count

def test_only_notices_this_reader_can_see_count():
    home = row(district="Alluri Sitharama Raju", d="2026-10-15", meta={"listed_at": "https://allurisitharamaraju.ap.gov.in/"})
    listed = row(district="Alluri Sitharama Raju", d="2026-10-16",
                 meta={"listed_at": "https://allurisitharamaraju.ap.gov.in/past-notices/tenders/page/2/?date_from=x"})
    assert rf.known_in_span([home], "Alluri Sitharama Raju", date(2026, 9, 30)) == 0
    assert rf.known_in_span([home, listed], "Alluri Sitharama Raju", date(2026, 9, 30)) == 1


@pytest.mark.parametrize("district, listed_at, seen", [
    ("West Godavari", "https://westgodavari.ap.gov.in/category/news/press-release/?cyear=2026", True),
    ("West Godavari", "https://westgodavari.ap.gov.in/past-notices/recruitment-en?date_from=1", True),
    ("Eluru", "https://eluru.ap.gov.in/category/news/press-release/", False),
    ("Prakasam", "https://prakasam.ap.gov.in/past-notices/announcements-en", True),
    ("Bapatla", "https://bapatla.ap.gov.in/notice_category/recruitments/?sortby=publish_date", True),
    ("Chittoor", "https://chittoor.ap.gov.in/documents/", False),
    ("East Godavari", "https://eastgodavari.ap.gov.in/whats-new/whats-new/", False),
])
def test_read_by_reader(district, listed_at, seen):
    assert dn.read_by_reader(district, listed_at) is seen


def test_extra_listings_are_read_and_mapped():
    slugs, presses = dn.reader_paths("West Godavari")
    assert "recruitment-en" in slugs and "/category/news/press-release/" in presses
    assert dn.reader_paths("Eluru") == (list(dn.NOTICE_CATEGORIES), [dn.PRESS_PATH])
    parsed = {"title": "Staff Nurse posts", "description": None, "date": date(2026, 11, 2), "date_end": None,
              "files": [], "page": None}
    raw = dn.to_raw("West Godavari", "westgodavari.ap.gov.in", "recruitment-en", parsed,
                    "https://westgodavari.ap.gov.in/past-notices/recruitment-en?date_from=2026-09-30&date_to=2026-12-10")
    assert raw["category"] == "recruitment"
    assert raw["url"] == "https://westgodavari.ap.gov.in/past-notices/recruitment-en?date_from=2026-11-02&date_to=2026-11-02"


# ---------------------------------------------------------------- the store on disk

def test_store_on_disk_keeps_its_promises():
    doc = json.loads(SEED.read_text(encoding="utf-8"))
    assert rf.row_problems(doc["rows"], date.fromisoformat(doc["window"]["to"])) == []
    assert set(doc["reads"]) == set(DISTRICTS) | {"PIB", "Lok Sabha"}
    assert all(doc["reads"][k] <= doc["window"]["to"] for k in doc["reads"])
    for r in doc["rows"]:
        if r["personal_list"]:
            assert not r["summary"] and not r["figures"] and not r["file_url"]


def test_a_dropped_connection_is_tried_again_and_a_refusal_is_not(monkeypatch):
    calls, pauses = [], []

    async def read_district(self, district, host):
        calls.append(district)
        if district == "Eluru":
            raise dn.SourceBlocked("certificate has expired")
        if district == "Krishna" or (district == "Bapatla" and calls.count("Bapatla") < 3):
            raise httpx.ConnectError("connection reset")
        return []

    async def sleep(seconds):
        pauses.append(seconds)
    monkeypatch.setattr(dn.DistrictNoticesScraper, "read_district", read_district)
    monkeypatch.setattr(rf.asyncio, "sleep", sleep)
    monkeypatch.setattr("app.scrapers.district_notices.check_district", lambda *a: None)
    doc = json.loads(SEED.read_text(encoding="utf-8"))
    got = asyncio.run(rf.read_districts(doc, TODAY, ["Eluru", "Bapatla", "Krishna"]))
    assert {d: r["status"] for d, r in got.items()} == {"Eluru": "blocked", "Bapatla": "ok", "Krishna": "down"}
    assert calls.count("Eluru") == 1 and calls.count("Bapatla") == 3 and calls.count("Krishna") == 3
    assert pauses == list(rf.RETRY_PAUSES)
