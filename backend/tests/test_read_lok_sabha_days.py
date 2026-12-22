"""
Parliament's answers, read the day they are laid (scripts/read_lok_sabha_days.py).

What these hold it to, each from an answer of 21 December 2026:
- a cell the ministry left empty keeps its place, so a 2026-27 figure is never read as 2021-22's (Q.215);
- "Eluru (West Godavari)" is Eluru: the office's old district in brackets is not the name (Q.215);
- a row is kept only when a second extraction prints the same name and values in the same order;
- the annexure heading, all capitals with the member's name, is not the table's title (Q.205);
- "Dr." and "No." end no sentence, and the minister's name and office are not part of the answer (Q.84, Q.30).
"""
import importlib.util
import pathlib

import pytest

ROOT = pathlib.Path(__file__).parents[1]
spec = importlib.util.spec_from_file_location("ls_days", ROOT / "scripts" / "read_lok_sabha_days.py")
ls = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ls)


def test_an_empty_cell_keeps_its_place():
    head, rows = ls.rows_of([
        ["District", "2021-22", "2022-23", "2023-24", "2024-25", "2025-26", "2026-27"],
        ["Alluri Sitharama\nRaju", "", "", "", "", "", "3"],
        ["Anantapur", "34", "34", "34", "20", "20", "20"],
        ["Bapatla", "", "", "", "", "", ""],
        ["Total", "300", "300", "300", "200", "200", "203"],
    ])
    assert head == ["District | 2021-22 | 2022-23 | 2023-24 | 2024-25 | 2025-26 | 2026-27"]
    assert rows == {"Alluri Sitharama Raju": [ls.BLANK] * 5 + ["3"], "Ananthapuramu": ["34", "34", "34", "20", "20", "20"]}


@pytest.mark.parametrize("cell,name", [
    ("Eluru (West\nGodavari)", "Eluru"), ("East Godavari\n(Rajahmundry)", "East Godavari"), ("Prakasham", "Prakasam"),
    ("NTR (Vijaywada)", "NTR"), ("Guntur District", "Guntur"), ("Total", None), ("Hyderabad", None), (None, None),
])
def test_names_as_ministries_spell_them(cell, name):
    assert ls.district_of(cell) == name


def test_a_row_must_be_printed_twice_the_same_way():
    raw = "8 Eluru 2.87 5.92 0.80 18.34\n9 Guntur 1.10 2.20 3.30 4.40\n"
    assert ls.found_again("Eluru", ["2.87", "5.92", "0.80", "18.34"], raw)
    assert not ls.found_again("Eluru", ["2.87", "0.80", "5.92", "18.34"], raw)
    assert not ls.found_again("Guntur", ["1.10", "2.20", "3.30", "4.4"], raw)


def test_the_annexure_heading_is_not_the_tables_title():
    text = ("ANNEXURE REFERRED TO IN REPLY TO PART (b) OF LOK SABHA UNSTARRED QUESTION\n"
            "NO. 205 ASKED BY A MEMBER ANSWERED ON 21.12.2026\nDistrict-wise dropout rate, Andhra Pradesh (%)\n")
    assert ls.title_above(text) == "District-wise dropout rate, Andhra Pradesh (%)"


def test_the_answer_starts_after_the_ministers_name():
    text = ("Will the Minister be pleased to state:\n(a) whether it is so?\nANSWER\nMINISTER OF CULTURE AND TOURISM\n(SHRI A NAME)\n"
            "(a) No such proposal has been received.\n")
    assert ls.answer_part(text) == "(a) No such proposal has been received.\n"


def test_an_abbreviation_ends_no_sentence():
    text = "It covers six districts, namely Bapatla, Dr. B.R. Ambedkar Konaseema and Tirupati. The rest follow. *****\nANNEXURE\nx"
    assert ls.sentences(text) == ["It covers six districts, namely Bapatla, Dr. B.R. Ambedkar Konaseema and Tirupati.", "The rest follow."]
