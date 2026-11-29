"""
A portal that moves its files must not grow a second copy of every paper.

APSDPS was rebuilt in November 2026: every file moved to /assets/documents/... under a web-safe name, and
essay-reports.html went away. Walking the new pages with an address-only dedupe would have added all 31
papers again beside the 36 already held, each with its own page. These cases use the addresses the
register held on 28 Nov 2026 and the addresses scripts/probe_portal.py read from Cloud Run that day.
"""

from app.scrapers.apsdps_publications import APSDPSPublicationsScraper
from app.scrapers.pdf_index import file_key, plan_relinks

OLD = "https://apsdps.ap.gov.in"
NEW_P = "https://apsdps.ap.gov.in/assets/documents/publications/"
NEW_POL = "https://apsdps.ap.gov.in/assets/documents/policies-20261004/"


def entry(url):
    return {"url": url, "title": "t" * 10, "page_url": "https://apsdps.ap.gov.in/policies.html", "page_title": "Policies", "file_type": "pdf"}


def test_real_renames_reduce_to_the_same_key():
    pairs = [
        (f"{OLD}/Policies/AP Electronics Manufacturing Policy 4.0 - 2024ITC_33770_MS5.pdf",
         f"{NEW_POL}ap-electronics-manufacturing-policy-4-0-2024itc-33770-ms5.pdf"),
        (f"{OLD}/Policies/AP Drone Policy 2024-29 - 2024INFRA_33986_MS18.pdf",
         f"{NEW_POL}ap-drone-policy-2024-29-2024infra-33986-ms18.pdf"),
        (f"{OLD}/Policies/AP Data Center Policy 4.0 - 2024ITC_33902_MS6.pdf",
         f"{NEW_POL}ap-data-center-policy-4-0-2024itc-33902-ms6.pdf"),
        (f"{OLD}/Policies/AP CAPACITY BUILDING POLICY 2025.pdf", f"{NEW_POL}ap-capacity-building-policy-2025.pdf"),
        (f"{OLD}/publications/2026FIN_MS74_E.pdf", f"{NEW_POL}2026fin-ms74-e.pdf"),
        (f"{OLD}/publications/July&August_Newsletter.pdf", f"{NEW_P}july-august_newsletter.pdf"),
        (f"{OLD}/publications/September_APSPDS_Newsletter.pdf", f"{NEW_P}september_apspds_newsletter.pdf"),
        (f"{OLD}/publications/MonthlyEconomicReport-JUL2026-27R2.pdf", f"{NEW_P}monthlyeconomicreport-jul2026-27r2.pdf"),
        (f"{OLD}/publications/AP Population Management - Discussion Note - 05.03.2026.pdf",
         f"{NEW_P}ap-population-management-discussion-note-05.03.2026.pdf"),
        (f"{OLD}/publications/Socio_Economic_Survey_2021-22.pdf", f"{NEW_P}Socio_Economic_Survey_2021-22.pdf"),
    ]
    for old, new in pairs:
        assert file_key(old) == file_key(new), (old, new)


def test_moved_papers_are_relinked_not_added():
    existing = {
        1: f"{OLD}/Policies/AP Drone Policy 2024-29 - 2024INFRA_33986_MS18.pdf",
        2: f"{OLD}/publications/MonthlyEconomicReport-JUL2026-27R2.pdf",
        3: f"{OLD}/pdf/Swarna-Andhra@2047.pdf",              # not on the new site
    }
    entries = [
        entry(f"{NEW_POL}ap-drone-policy-2024-29-2024infra-33986-ms18.pdf"),
        entry(f"{NEW_P}monthlyeconomicreport-jul2026-27r2.pdf"),
        entry(f"{NEW_P}monthlyeconomicreport-aug2026.pdf"),  # a new paper
    ]
    moves, fresh, gone = plan_relinks(existing, entries)
    assert moves[1]["url"].endswith("ap-drone-policy-2024-29-2024infra-33986-ms18.pdf")
    assert moves[2]["url"].endswith("monthlyeconomicreport-jul2026-27r2.pdf")
    assert [e["url"] for e in fresh] == [f"{NEW_P}monthlyeconomicreport-aug2026.pdf"]
    assert gone == [3]


def test_an_address_already_held_is_neither_moved_nor_added():
    url = f"{NEW_P}Socio_Economic_Survey_2021-22.pdf"
    moves, fresh, gone = plan_relinks({7: url}, [entry(url)])
    assert (moves, fresh, gone) == ({}, [], [])


def test_a_listed_address_is_never_moved_away_from():
    # The old file is still listed beside a renamed copy: both are real links, so nothing moves.
    old = f"{OLD}/publications/Socio_Economic_Survey_2022-23.pdf"
    new = f"{NEW_P}socio-economic-survey-2022-23.pdf"
    moves, fresh, gone = plan_relinks({4: old}, [entry(old), entry(new)])
    assert moves == {} and [e["url"] for e in fresh] == [new] and gone == []


def test_an_uncertain_match_is_added_not_moved():
    # Two held papers with the same file name in different folders: which one moved is unknowable.
    existing = {1: f"{OLD}/2024/report.pdf", 2: f"{OLD}/2025/report.pdf"}
    moves, fresh, _ = plan_relinks(existing, [entry(f"{NEW_P}Report.pdf")])
    assert moves == {} and len(fresh) == 1
    # Two new links for one held paper: same.
    moves, fresh, _ = plan_relinks({1: f"{OLD}/a/annual-report-2025.pdf"},
                                   [entry(f"{NEW_P}annual_report_2025.pdf"), entry(f"{NEW_POL}Annual Report 2025.pdf")])
    assert moves == {} and len(fresh) == 2
    # A key too short to mean anything ("note.pdf" vs "NOTE.pdf").
    moves, fresh, _ = plan_relinks({1: f"{OLD}/x/note.pdf"}, [entry(f"{NEW_P}NOTE.pdf")])
    assert moves == {} and len(fresh) == 1


def test_apsdps_reads_the_two_pages_that_carry_files():
    pages = APSDPSPublicationsScraper.INDEX_PAGES
    assert pages == ("https://apsdps.ap.gov.in/publications.html", "https://apsdps.ap.gov.in/policies.html")
    assert not any("essay-reports" in p for p in pages)


# ---- the same, through the database: the document keeps its id and title, only its address changes

import pytest  # noqa: E402
import sqlalchemy as sa  # noqa: E402

from app.database import get_db_context  # noqa: E402
from app.models.document import Document, DocumentType  # noqa: E402

TEST_PORTAL = "Relink test portal"


class _Register(APSDPSPublicationsScraper):
    PUBLIC_NAME = TEST_PORTAL

    async def gate(self, rows):          # the sanity gate has its own tests; here the database is under test
        return rows


async def _wipe():
    async with get_db_context() as db:
        await db.execute(sa.delete(Document).where(Document.source_portal == TEST_PORTAL))
        await db.commit()


@pytest.mark.requires_db
@pytest.mark.asyncio
async def test_save_relinks_in_place_and_adds_only_the_new_paper():
    await _wipe()
    old = f"{OLD}/Policies/AP Drone Policy 2024-29 - 2024INFRA_33986_MS18.pdf"
    async with get_db_context() as db:
        db.add(Document(title="AP Drone Policy 2024-29", title_telugu="ఏపీ డ్రోన్ విధానం", document_type=DocumentType.POLICY,
                        source_url=old, source_portal=TEST_PORTAL, file_type="pdf"))
        await db.commit()
    async with get_db_context() as db:
        before = (await db.execute(sa.select(Document).where(Document.source_portal == TEST_PORTAL))).scalar_one()
    new = f"{NEW_POL}ap-drone-policy-2024-29-2024infra-33986-ms18.pdf"
    added = f"{NEW_P}monthlyeconomicreport-aug2026.pdf"
    try:
        s = _Register()
        saved = await s._save([entry(new), entry(added)])
        async with get_db_context() as db:
            rows = (await db.execute(sa.select(Document).where(Document.source_portal == TEST_PORTAL))).scalars().all()
        by_url = {d.source_url: d for d in rows}
        assert saved == 1 and len(rows) == 2
        moved = by_url[new]
        assert moved.id == before.id and moved.title == "AP Drone Policy 2024-29" and moved.title_telugu == "ఏపీ డ్రోన్ విధానం"
        assert moved.source_page_url == "https://apsdps.ap.gov.in/policies.html"
        assert old not in by_url and added in by_url
        assert any("moved to a new address" in n for n in s.notes)
        # A second run changes nothing.
        assert await _Register()._save([entry(new), entry(added)]) == 0
    finally:
        await _wipe()


# ---- "Open PDF ↗": the first paper the rebuilt site added (Socio Economic Survey 2023-24) was saved under it

from app.scrapers.pdf_index import is_stub  # noqa: E402
from app.models.document import DocumentTranslationStatus  # noqa: E402


def test_open_pdf_with_an_arrow_is_a_stub_and_the_file_name_is_used():
    assert is_stub("Open PDF ↗") and is_stub("Download.") and is_stub("  PDF ")
    assert not is_stub("Socio Economic Survey 2023-24") and not is_stub("AP Space Policy")
    s = APSDPSPublicationsScraper()
    assert s._title("Open PDF ↗", f"{NEW_P}socio-economic-survey-2023-24.pdf") == "Socio Economic Survey 2023-24"
    assert s._title("Open PDF ↗", f"{NEW_POL}ap-capacity-building-policy-2025.pdf") == "AP Capacity Building Policy 2025"
    # A name that already carries capitals is left as the publisher wrote it.
    assert s._title("Download", f"{OLD}/publications/Socio_Economic_Survey_2021-22.pdf") == "Socio Economic Survey 2021-22"


@pytest.mark.requires_db
@pytest.mark.asyncio
async def test_a_stub_title_already_saved_is_replaced_and_sent_back_for_translation():
    await _wipe()
    url = f"{NEW_P}socio-economic-survey-2023-24.pdf"
    async with get_db_context() as db:
        db.add(Document(title="Open PDF ↗", title_telugu="పీడీఎఫ్ తెరవండి", document_type=DocumentType.ANNUAL_REPORT,
                        translation_status=DocumentTranslationStatus.COMPLETED, source_url=url,
                        source_portal=TEST_PORTAL, file_type="pdf"))
        db.add(Document(title="AP Space Policy", title_telugu="ఏపీ అంతరిక్ష విధానం", document_type=DocumentType.POLICY,
                        translation_status=DocumentTranslationStatus.COMPLETED, source_url=f"{NEW_POL}ap-space-policy.pdf",
                        source_portal=TEST_PORTAL, file_type="pdf"))
        await db.commit()
    try:
        s = _Register()
        rows = [dict(entry(url), title=s._title("Open PDF ↗", url)),
                dict(entry(f"{NEW_POL}ap-space-policy.pdf"), title="Space policy, as relabelled")]
        assert await s._save(rows) == 0
        async with get_db_context() as db:
            docs = {d.source_url: d for d in (await db.execute(
                sa.select(Document).where(Document.source_portal == TEST_PORTAL))).scalars().all()}
        fixed = docs[url]
        assert fixed.title == "Socio Economic Survey 2023-24" and fixed.title_telugu is None
        assert fixed.translation_status == DocumentTranslationStatus.PENDING
        # A real title is never overwritten, even when the link text changes.
        kept = docs[f"{NEW_POL}ap-space-policy.pdf"]
        assert kept.title == "AP Space Policy" and kept.title_telugu == "ఏపీ అంతరిక్ష విధానం"
        assert any("stub title" in n for n in s.notes)
    finally:
        await _wipe()
