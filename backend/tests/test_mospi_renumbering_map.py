"""
WHY THIS TEST EXISTS

mospi_renumbering.json decides which register row a renumbered report row
updates. A wrong pair rewrites one project's history with another's, so
the file is held to the same standard as the parser: every pair names two
codes that exist in the two editions, in the same sector, once, with the
evidence it was accepted on. The importer must follow the file and only
the file.
"""
import asyncio
import json
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.scrapers.mospi_editions import Edition
from app.scrapers.mospi_projects import (
    MospiProjectsScraper, absent_note, new_code_for, old_code_for, renumbering, with_absent_note,
)
from scripts.mospi_renumbering import check, new_rows_for_check

FIXTURES = Path(__file__).parent / "fixtures"


def rows(name):
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))["rows"]


def test_every_pair_is_consistent_with_both_editions():
    assert check(rows("mospi_ap_rows_june2025.json"), new_rows_for_check()) == []


def test_the_map_reads_both_ways_and_knows_polavaram():
    assert old_code_for("701415") == "N30000002"
    assert new_code_for("N30000002") == "701415"
    assert old_code_for("000000") is None and new_code_for("nope") is None
    assert len(renumbering()) >= 60


def test_a_code_used_twice_is_refused(tmp_path, monkeypatch):
    bad = tmp_path / "map.json"
    bad.write_text(json.dumps({"pairs": [
        {"new": "1", "old": "A", "how": "reviewed", "evidence": "x"},
        {"new": "2", "old": "A", "how": "reviewed", "evidence": "x"},
    ]}), encoding="utf-8")
    monkeypatch.setattr("app.scrapers.mospi_projects.RENUMBERING_FILE", str(bad))
    renumbering.cache_clear()
    try:
        with pytest.raises(ValueError):
            renumbering()
    finally:
        renumbering.cache_clear()


# The importer follows the map

class StubDB:
    """Answers the two queries _find_existing and _note_absent make, by
    reading the literal values in the compiled statement."""

    def __init__(self, projects):
        self.projects = projects

    async def execute(self, stmt):
        sql = str(stmt.compile(compile_kwargs={"literal_binds": True}))
        if "source_url !=" in sql:
            absent = [p for p in self.projects if f"'{p.source_url}'" not in sql]
            return SimpleNamespace(scalars=lambda: SimpleNamespace(all=lambda: absent))
        hit = next((p for p in self.projects if f"'{p.external_id}'" in sql), None)
        return SimpleNamespace(scalar_one_or_none=lambda: hit)


def project(**over):
    base = dict(id=1, external_id="N30000002", title="POLAVARAM IRRIGATION PROJECT", source_url="june.pdf",
                source_portal="MOSPI_IPMD", description="Central-sector project tracked in the June 2025 report.")
    base.update(over)
    return SimpleNamespace(**base)


def find(row, projects):
    return asyncio.run(MospiProjectsScraper()._find_existing(StubDB(projects), row, {}))


def test_a_renumbered_row_lands_on_the_row_the_map_names():
    old = project()
    hit, how = find({"code": "701415", "legacy_code": None, "name": "Polavaram Irrigation Project"}, [old])
    assert hit is old and how == "renumbering map"


def test_the_current_code_wins_over_the_map():
    rekeyed = project(id=1, external_id="701415")
    stale = project(id=2, external_id="N30000002")
    hit, how = find({"code": "701415", "legacy_code": None, "name": "Polavaram Irrigation Project"}, [rekeyed, stale])
    assert hit is rekeyed and how == "code"


def test_a_code_outside_the_map_is_new_unless_the_title_says_otherwise():
    hit, how = find({"code": "999999", "legacy_code": None, "name": "Something else"}, [project()])
    assert hit is None and how == "new"


def test_rows_the_edition_did_not_list_are_marked_once():
    july = Edition(2026, 7, "MoSPI flash report, July 2026", "july.pdf")
    listed = project(id=1, source_url="july.pdf")
    dropped = project(id=2, external_id="N42000005", source_url="june.pdf",
                      description="Central-sector project tracked in the June 2025 report.")
    already = project(id=3, external_id="N42000007", source_url="june.pdf",
                      description="Tracked. " + absent_note(july.label))
    n = asyncio.run(MospiProjectsScraper()._note_absent(StubDB([listed, dropped, already]), july))
    assert n == 1
    assert dropped.description.endswith(absent_note(july.label))
    assert "July 2026" not in listed.description
    assert already.description.count("Not listed") == 1


def test_a_row_unlisted_for_months_carries_one_sentence_for_the_newest_edition():
    d = with_absent_note("Tracked in June 2025. " + absent_note("MoSPI flash report, July 2026"),
                         "MoSPI flash report, August 2026")
    assert d == "Tracked in June 2025. Not listed among ongoing projects in the MoSPI flash report, August 2026."


# "printed" pairs: MoSPI's own link between the codes (15 Nov 2026)
#
# The February to May 2026 reports print each row's pre-PAIMANA code under its PAIMANA code. Works that
# finished before July 2026 (the Bhogapuram fuel farm, the Dornala to Kunta Junction road, 15 more) are
# printed WITHOUT the old code in every other edition, so their readings for July 2025 to January 2026
# and June 2026 joined nothing. A pair marked "printed" claims MoSPI's authority, so the check holds it to
# exactly what MoSPI printed.

def _map(tmp_path, *pairs):
    path = tmp_path / "map.json"
    path.write_text(json.dumps({"pairs": list(pairs)}), encoding="utf-8")
    return str(path)


def _old(code, ptype="roads"):
    return {"code": code, "ptype": ptype}


def _new(code, legacy, ptype="roads"):
    return {"code": code, "legacy_code": legacy, "ptype": ptype}


def test_a_printed_pair_must_name_the_old_code_mospi_printed(tmp_path):
    path = _map(tmp_path, {"new": "618062", "old": "N24002140", "how": "printed", "evidence": "x"})
    problems = check([_old("N24002140"), _old("N24002147")], [_new("618062", "N24002147")], path)
    assert problems and "prints old code N24002147" in problems[0]
    path = _map(tmp_path, {"new": "618062", "old": "N24002147", "how": "printed", "evidence": "x"})
    assert check([_old("N24002147")], [_new("618062", "N24002147")], path) == []


def test_only_a_printed_pair_with_a_note_may_cross_sectors(tmp_path):
    old, new = [_old("N16000538", "industrial")], [_new("616235", "N16000538", "infrastructure")]
    for pair, ok in (
        ({"how": "printed"}, False),                                   # printed, but no reason given
        ({"how": "matched", "sector_note": "relabelled"}, False),      # a note cannot rescue a guess
        ({"how": "printed", "sector_note": "MoSPI relabelled the sector"}, True),
    ):
        path = _map(tmp_path, {"new": "616235", "old": "N16000538", "evidence": "x", **pair})
        assert (check(old, new, path) == []) is ok, pair


def test_every_printed_pair_in_the_map_is_in_the_february_report():
    feb = {r["code"]: r for r in rows("mospi_ap_rows_feb2026.json")}
    doc = json.loads(Path(__file__).resolve().parent.parent.joinpath(
        "app", "scrapers", "mospi_renumbering.json").read_text(encoding="utf-8"))
    printed = [p for p in doc["pairs"] if p["how"] == "printed"]
    assert len(printed) == 17
    for p in printed:
        assert feb[p["new"]]["legacy_code"] == p["old"], p["new"]


def test_the_history_import_now_joins_works_that_finished_before_july_2026():
    from scripts.import_mospi_history import codes_for
    # Dornala to Kunta Junction (#601): the December 2025 report prints 618062 with no old code.
    assert "N24002147" in codes_for({"code": "618062", "legacy_code": None})
    # Rampachodavaram to Koyyuru (#571): matched on cost to the paisa; MoSPI prints an older code.
    assert "N24001954" in codes_for({"code": "618145", "legacy_code": "N24001263"})
