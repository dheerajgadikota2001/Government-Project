"""
News On AIR (scripts/read_news_on_air.py): the rule that decides what is kept, and what stops the run.

The rule looks at the headline alone, so nobody chooses what is shown. These hold it to that, and to never
changing an item already kept, never taking an item dated ahead of today, and never writing an empty read.
"""
import importlib.util
import json
import pathlib
from datetime import date

import pytest

ROOT = pathlib.Path(__file__).parents[1]
spec = importlib.util.spec_from_file_location("air", ROOT / "scripts" / "read_news_on_air.py")
air = importlib.util.module_from_spec(spec)
spec.loader.exec_module(air)
TODAY = date(2026, 12, 21)


@pytest.mark.parametrize("title,districts", [
    ("₹600 crore road projects planned in Tirupati district over next six months", ["Tirupati"]),
    ("Govt approves ₹694 crore for upgradation of 47-km Nuzvid-Laxmipuram highway in Andhra Pradesh", ["Eluru"]),
    ("Cyclone Akvan crosses south Odisha and north Andhra Pradesh coasts near Gopalpur", []),
    ("IMD forecasts dense fog over Delhi, Haryana, East UP and other states today", None),
    ("Winter Session of Parliament begins", None),
])
def test_the_rule_reads_the_headline_alone(title, districts):
    assert air.keep(title) == districts


def item(i, d="2026-12-20", title="Andhra Pradesh item"):
    return {"id": i, "date": d, "title": title, "url": f"https://www.newsonair.gov.in/{i}/", "districts": []}


def test_a_kept_item_is_never_changed_and_new_ones_come_first():
    doc = {"items": [item(1, "2026-12-10", "as first read")]}
    out, new = air.merge(doc, {1: item(1, "2026-12-10", "changed later"), 2: item(2)}, TODAY)
    assert new == 1 and [x["id"] for x in out["items"]] == [2, 1] and out["items"][1]["title"] == "as first read"
    assert out["read_on"] == "2026-12-21"


def test_an_item_from_tomorrow_or_an_empty_read_stops_the_run():
    with pytest.raises(RuntimeError, match="ahead of today"):
        air.merge({}, {1: item(1, "2026-12-23")}, TODAY)
    with pytest.raises(RuntimeError, match="no item"):
        air.merge({"items": [item(1)]}, {}, TODAY)


def test_the_store_on_disk_follows_the_rule():
    doc = json.loads((ROOT / "seed" / "news_on_air.json").read_text(encoding="utf-8"))
    dates = [x["date"] for x in doc["items"]]
    assert dates == sorted(dates, reverse=True) and dates[0] <= doc["read_on"] and dates[-1] >= doc["from"]
    assert len({x["id"] for x in doc["items"]}) == len(doc["items"]) >= 100
    for x in doc["items"]:
        assert air.keep(x["title"]) == x["districts"], x["title"]
        assert x["url"].startswith(("https://www.newsonair.gov.in/", "https://newsonair.gov.in/"))
