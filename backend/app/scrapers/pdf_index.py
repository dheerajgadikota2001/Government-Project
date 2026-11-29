"""
Shared machinery for portals that publish documents as plain links.

Several AP portals are ordinary static sites: a page of anchors pointing at
PDFs sitting on the same server. CSE (Educational Statistics) and APSDPS
(Statistical publications) are both this shape, and writing the same
walk-the-links-and-save-the-PDFs loop twice would mean fixing the same bug
twice later.

What a subclass supplies is *where to look* and *what counts*; everything
about fetching, filtering, titling, deduping and provenance lives here.

DESIGN NOTES

Titles come from the anchor text where the anchor has any, and from the file
name otherwise. Government sites are inconsistent about this: some link
"Educational Statistics 2022-23", others link the bare word "Download" inside
a row whose meaning is in the cell beside it. So when the anchor text is
useless (a "Download"/"Click here"/"PDF" stub, or shorter than a few
characters), the file name is cleaned up and used instead. A document titled
"Download" would be worthless in a search result.

Years are read out of the title or the URL — "2022-23" and "2022_23" both
appear, as does a bare "2023". The first year of a financial-year range is
what gets stored, because that is how the rest of the platform indexes
budget-year data.

Nothing is followed off-host. A government page linking out to a third-party
mirror is not a source this platform will cite.
"""

from datetime import datetime, timezone
from typing import Iterable, Optional
from urllib.parse import urljoin, urlparse, unquote
import re

from bs4 import BeautifulSoup
from sqlalchemy import select

from app.scrapers.base import BaseScraper, ScrapeIncomplete
from app.scrapers.sanity import FieldRule, SanityAbort, SanitySpec
from app.database import get_db_context
from app.models.document import Document, DocumentTranslationStatus, DocumentType
from app.utils.logger import logger

DOC_EXTENSIONS = (".pdf", ".xls", ".xlsx", ".doc", ".docx")

# Anchor text that tells a reader nothing. When this is all we have, the file
# name is used for the title instead.
STUB_TEXT = {
    "download", "click here", "click", "here", "pdf", "view", "open",
    "read more", "more", "link", "download pdf", "view pdf", "details",
    # Seen live on APSDPS: three real publications — including the Monthly
    # Economic Report — were saved titled "Download the file".
    "download the file", "download file", "download here", "view details",
    "read the report", "download report", "know more",
    # APSDPS after its November 2026 rebuild: "Open PDF ↗". The arrow is stripped by is_stub before matching.
    "open pdf", "open file", "view file",
}

# Short words the file-name fallback keeps in capitals ("ap-drone-policy" reads "AP Drone Policy").
_UPPER = {"ap", "it", "ms", "gcc", "msme", "edp", "ppp", "gst", "sdg", "go", "eoi"}


def is_stub(text: str) -> bool:
    """True when link text tells a reader nothing: a "Download"/"Open PDF ↗" stub, or almost nothing at all."""
    clean = squash(re.sub(r"[^\w\s]", " ", (text or "").lower()))
    return len(clean) <= 3 or clean in STUB_TEXT


def squash(text: str) -> str:
    return re.sub(r"\s+", " ", text or "").strip()


def file_key(url: str) -> str:
    """The file's name with case, spaces and punctuation taken out, and no extension.

    When a portal is rebuilt it often moves every file to a new folder and renames it to a web-safe form:
    APSDPS, November 2026, moved "Policies/AP Drone Policy 2024-29 - 2024INFRA_33986_MS18.pdf" to
    "assets/documents/policies-20261004/ap-drone-policy-2024-29-2024infra-33986-ms18.pdf". Both reduce to
    "apdronepolicy2024292024infra33986ms18". The folder is ignored on purpose: it is what moved.
    """
    name = unquote(urlparse(url).path).rsplit("/", 1)[-1]
    name = re.sub(r"\.[a-z0-9]{2,5}$", "", name, flags=re.I)
    return re.sub(r"[^a-z0-9]", "", name.lower())


def plan_relinks(existing: dict[int, str], entries: list[dict]) -> tuple[dict[int, dict], list[dict], list[int]]:
    """Match links that are new by address to documents we already hold, by file name.

    existing is {document id: its stored address} for this portal; entries are this run's links.
    Returns (moves, fresh, gone):
      moves  {document id: the entry it moved to}. The document keeps its id, title and translation, so its
             page and every link to it stay; only the address changes.
      fresh  entries that are new documents.
      gone   ids of documents whose address is not on the site any more and that nothing matched. They are
             reported, never deleted: a file that left the index can still be the paper a page cites.

    A move needs a match that is certain: one stored document and one new link with the same file key, the
    stored address no longer listed, and a key long enough to mean something. Anything less is treated as a
    new document. A duplicate costs a reader one extra row; a wrong move would point a document at another
    paper.
    """
    listed = {e["url"] for e in entries}
    held = set(existing.values())
    unmatched = [e for e in entries if e["url"] not in held]
    gone_ids = [i for i, u in existing.items() if u not in listed]

    by_key_old: dict[str, list[int]] = {}
    for i in gone_ids:
        by_key_old.setdefault(file_key(existing[i]), []).append(i)
    by_key_new: dict[str, list[dict]] = {}
    for e in unmatched:
        by_key_new.setdefault(file_key(e["url"]), []).append(e)

    moves: dict[int, dict] = {}
    for key, olds in by_key_old.items():
        news = by_key_new.get(key, [])
        if len(key) >= 8 and len(olds) == 1 and len(news) == 1:
            moves[olds[0]] = news[0]
    moved_urls = {e["url"] for e in moves.values()}
    fresh = [e for e in unmatched if e["url"] not in moved_urls]
    gone = [i for i in gone_ids if i not in moves]
    return moves, fresh, gone


class PdfIndexScraper(BaseScraper):
    """
    Walks one or more index pages and saves every document link it finds.

    Subclass contract:
        PORTAL_NAME     internal id (BaseScraper)
        BASE_URL        the site root — links off this host are ignored
        PUBLIC_NAME     what appears on the /updates page and in provenance
        INDEX_PAGES     the pages to walk
        DEPARTMENT      the publishing department, stored on every row
        DOC_TYPE        the DocumentType for everything this portal serves
        REQUIRE         optional: substrings, one of which must appear in the
                        link text or URL for it to count. Omit to take all.
    """

    PUBLIC_NAME: str = ""
    INDEX_PAGES: tuple[str, ...] = ()
    DEPARTMENT: str = ""
    DOC_TYPE: DocumentType = DocumentType.OTHER
    REQUIRE: tuple[str, ...] = ()
    # Shared by every PDF-register scraper (statistics publications, school
    # education, Polavaram). These registers are small and grow slowly, so the
    # floor is a single row — the value here is in the field rules, which catch
    # a link list that has started pointing somewhere else.
    SANITY = SanitySpec(
        min_rows=1,
        fields={
            "title": FieldRule(required=True, min_len=8, max_len=500),
            "url": FieldRule(required=True, min_len=10),
            "page_url": FieldRule(min_len=10),
        },
        key_field="url",
    )

    async def scrape(self) -> int:
        self.log_start()
        total = 0
        links_found = 0
        seen: set[str] = set()      # within-run dedupe: index pages overlap
        failure: BaseException | None = None
        try:
            # Walk every index page first, then check and save the whole run as
            # one batch. Saving page by page sent each page's links through the
            # sanity gate on their own, against a remembered best taken from the
            # biggest page. A home page that lists three recent documents then
            # looked like a collapsed register, and the run was refused at the
            # first page every time (APSDPS: "parsed 3 rows against a recent best
            # of 20", 1 Nov 2026). The register is the union of the pages, so the
            # union is what the gate must judge.
            batch: list[dict] = []
            for page in self.INDEX_PAGES:
                found = await self._walk(page, seen)
                if not found:
                    logger.warning(f"[{self.PORTAL_NAME}] No documents on {page}")
                    continue
                logger.info(f"[{self.PORTAL_NAME}] {page}: {len(found)} links")
                batch.extend(found)
            links_found = len(batch)
            if batch:
                total = await self._save(batch)
                logger.info(f"[{self.PORTAL_NAME}] {links_found} links across the index pages, {total} new")
        except SanityAbort:
            # A deliberate refusal. It has to reach the recorder as BLOCKED, not
            # be flattened into a crash here.
            raise
        except Exception as e:
            self.log_error("Scrape failed", e)
            failure = e
        finally:
            await self.close()

        if failure is None and not self.unreachable() and links_found == 0:
            # Every index page answered and not one document link matched.
            # These registers are never empty: CSE has always carried its
            # Educational Statistics volumes, APSDPS its publications, PPA its
            # annual reports. Zero links means the page was rebuilt around us,
            # which is precisely the drift this platform exists to catch and
            # precisely the shape of failure that used to pass as a clean run.
            failure = ScrapeIncomplete(
                f"{len(self.INDEX_PAGES)} index page(s) answered but no document link "
                "matched. The page layout or the REQUIRE filter has drifted; re-probe "
                "the portal before changing the parser."
            )
        return self.finish(total, failure)

    async def _walk(self, page_url: str, seen: set[str]) -> list[dict]:
        try:
            r = await self.fetch(page_url)
        except Exception as e:
            logger.warning(f"[{self.PORTAL_NAME}] {page_url} failed: {e}")
            return []

        soup = BeautifulSoup(r.text, "lxml")
        page_title = squash(soup.title.get_text()) if soup.title else self.PUBLIC_NAME
        host = urlparse(self.BASE_URL).netloc

        out = []
        for a in soup.find_all("a", href=True):
            url = urljoin(page_url, a["href"])
            if not self._is_document(url):
                continue
            # Never cite a mirror: only files served by the portal itself.
            if urlparse(url).netloc and urlparse(url).netloc != host:
                continue
            text = squash(a.get_text())
            if self.REQUIRE and not any(
                k.lower() in text.lower() or k.lower() in url.lower() for k in self.REQUIRE
            ):
                continue
            if url in seen:
                continue
            seen.add(url)
            out.append({
                "url": url,
                "title": self._title(text, url),
                "page_url": page_url,
                "page_title": page_title,
                "file_type": self._extension(url),
            })
        return out

    def _is_document(self, url: str) -> bool:
        path = urlparse(url).path.lower()
        return path.endswith(DOC_EXTENSIONS)

    def _extension(self, url: str) -> str:
        return urlparse(url).path.rsplit(".", 1)[-1].lower()

    def _title(self, anchor_text: str, url: str) -> str:
        clean = squash(anchor_text)
        if not is_stub(clean):
            return clean[:500]
        # Fall back to the file name: "Educational%20Statistics%202022-23.pdf"
        name = unquote(urlparse(url).path.rsplit("/", 1)[-1])
        name = re.sub(r"\.(pdf|xlsx?|docx?)$", "", name, flags=re.I)
        # Separators become spaces, except a dash between digits: "2023-24" is a financial year, not two words.
        name = squash(re.sub(r"(?<!\d)[_\-]+|[_\-]+(?!\d)", " ", name))
        if name and name == name.lower():
            # A web-safe name ("socio-economic-survey-2023-24") is all lower case; give it a reader's capitals.
            name = " ".join(w.upper() if w in _UPPER else w[:1].upper() + w[1:] for w in name.split(" "))
        return name[:500] or "Untitled document"

    def _year(self, title: str, url: str) -> Optional[int]:
        """
        The publication year, or None.

        None is a correct answer here and is preferred to a wrong one. These
        titles carry numbers that look like years but are not: "Swarna Andhra
        @2047" is a vision document's name, "Vision 2030" likewise, and filing
        either under that year would push it past every real document in a
        date-sorted list and answer "what did the state publish in 2047".
        So anything past next year is rejected, and a plausible year is only
        taken from a four-digit number that is not glued to other digits.
        """
        blob = f"{title} {unquote(url)}"
        horizon = datetime.now(timezone.utc).year + 1

        # Financial-year ranges are unambiguous: 2022-23, 2022_23, 2022-2023.
        m = re.search(r"\b(19|20)(\d{2})\s*[-_/]\s*(?:\d{2}|\d{4})\b", blob)
        if m:
            year = int(m.group(1) + m.group(2))
            if 1950 <= year <= horizon:
                return year

        # Otherwise take the latest plausible bare year — documents are titled
        # "... Report 2024" far more often than they are titled by an old year.
        candidates = [
            int(y) for y in re.findall(r"(?<![\d@])((?:19|20)\d{2})(?![\d])", blob)
            if 1950 <= int(y) <= horizon
        ]
        return max(candidates) if candidates else None

    def extra_description(self, entry: dict) -> Optional[str]:
        """Subclasses may add a line of context. Default: the page it came from."""
        return f"Published on {entry['page_title']}" if entry.get("page_title") else None

    def classify(self, entry: dict) -> DocumentType:
        """
        The type for one document. Defaults to the portal's DOC_TYPE.

        A portal rarely publishes one kind of thing. APSDPS serves industrial
        policies, statistical surveys and newsletters from the same index, and
        filing all of them as annual reports made the type filter lie: a reader
        asking for the state's policies would not find twenty of them. So the
        type is decided per document, and a subclass overrides this to say how.
        """
        return self.DOC_TYPE

    async def _save(self, entries: Iterable[dict]) -> int:
        entries = await self.gate(list(entries))
        saved = 0
        now = datetime.now(timezone.utc)
        async with get_db_context() as db:
            # Documents this portal already holds, so a file that moved is relinked, not added twice.
            held = (await db.execute(
                select(Document.id, Document.source_url, Document.title).where(Document.source_portal == self.PUBLIC_NAME)
            )).all()
            moves, fresh, gone = plan_relinks({i: u for i, u, _ in held if u}, entries)
            for doc_id, e in moves.items():
                doc = await db.get(Document, doc_id)
                logger.info(f"[{self.PUBLIC_NAME}] moved: {doc.source_url} -> {e['url']}")
                doc.source_url = e["url"]
                doc.source_page_url = e["page_url"]
                doc.source_page_title = e["page_title"][:500] if e.get("page_title") else doc.source_page_title
                doc.last_scraped_at = now
            if moves:
                self.note(f"{len(moves)} document(s) moved to a new address on the portal and were relinked")
            # A document saved under a stub title ("Open PDF ↗") gets the title this run reads for it. Its Telugu
            # title was made from the stub, so it is cleared and the document goes back in the translation queue.
            by_url = {e["url"]: e for e in entries}
            target = {u: i for i, u, _ in held if u in by_url}
            target.update({e["url"]: i for i, e in moves.items()})
            url_of = {i: u for u, i in target.items()}
            retitled = 0
            for i, _, title in held:
                url = url_of.get(i)
                if url is None or not is_stub(title) or is_stub(by_url[url]["title"]):
                    continue
                doc = await db.get(Document, i)
                logger.info(f"[{self.PUBLIC_NAME}] retitled #{i}: {title!r} -> {by_url[url]['title']!r}")
                doc.title = by_url[url]["title"]
                doc.title_telugu = None
                doc.translation_status = DocumentTranslationStatus.PENDING
                retitled += 1
            if retitled:
                self.note(f"{retitled} document(s) saved under a stub title were given their real title")
            if gone:
                # A log line, not a note: the same papers would otherwise be reported in every morning's email.
                logger.info(f"[{self.PUBLIC_NAME}] {len(gone)} document(s) we hold are no longer listed; kept")
            for e in fresh:
                try:
                    # The address check stays: an address held under another portal name is still the same file.
                    dupe = await db.execute(
                        select(Document).where(Document.source_url == e["url"])
                    )
                    if dupe.scalar_one_or_none():
                        continue
                    year = self._year(e["title"], e["url"])
                    db.add(Document(
                        title=e["title"],
                        document_type=self.classify(e),
                        year=year,
                        department=self.DEPARTMENT,
                        description=self.extra_description(e),
                        source_url=e["url"],
                        source_portal=self.PUBLIC_NAME,
                        source_page_url=e["page_url"],
                        source_page_title=e["page_title"][:500] if e.get("page_title") else None,
                        file_type=e["file_type"],
                        retrieved_at=now,
                        last_scraped_at=now,
                    ))
                    saved += 1
                except Exception as ex:
                    logger.warning(f"[{self.PUBLIC_NAME}] Save failed for '{e.get('title','')[:60]}': {ex}")
        return saved
