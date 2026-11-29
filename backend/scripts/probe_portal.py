r"""
Look at a portal the way its scraper does, and say where its documents went.

WHY

When a portal is rebuilt, the daily run only learns that a page is gone or that
it found fewer links. To fix the scraper we need to see the new site: which
pages answer, which carry document links, and whether the page is a script
shell that a plain fetch cannot read. This script answers that from the same
place the scraper runs (Cloud Run), with the scraper's own client and headers,
so what it sees is what the scraper sees. Many state portals refuse or time out
from other networks, so a check from a laptop or a fetch tool can mislead.

It only reads. It writes nothing to the database and saves nothing.

USAGE (from backend\, or as a one-off run of the refresh job)

    python scripts/probe_portal.py APSDPS_Publications
    python scripts/probe_portal.py https://apsdps.ap.gov.in/ https://apsdps.ap.gov.in/publications.html

With a portal name it probes that scraper's INDEX_PAGES. It then follows every
same-site HTML page those pages link to (up to --max pages) and reports, for
each page: the HTTP status, the size, whether it looks like a script shell, and
how many document links it carries, with a sample. The last lines list the
pages that carry document links, which are the candidates for INDEX_PAGES.
"""

import argparse
import asyncio
import os
import re
import sys
from urllib.parse import urldefrag, urljoin, urlparse

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from bs4 import BeautifulSoup  # noqa: E402

from app.scrapers.base import BaseScraper  # noqa: E402
from app.scrapers.pdf_index import DOC_EXTENSIONS, PdfIndexScraper  # noqa: E402

PAGE_EXT = ("", ".html", ".htm", ".php", ".aspx", ".jsp")


class _Probe(BaseScraper):
    """A scraper with no work of its own: only its client, headers and retries."""
    PORTAL_NAME = "probe"

    async def scrape(self) -> int:  # pragma: no cover - never run as a scraper
        return 0


def _scraper_classes() -> dict[str, type]:
    from scripts.run_all_scrapers import SCRAPERS  # the runner's own list, so names match the logs
    return {cls.PORTAL_NAME: cls for _, _, cls in SCRAPERS if issubclass(cls, PdfIndexScraper)}


def _is_page(url: str, host: str) -> bool:
    p = urlparse(url)
    if p.scheme not in ("http", "https") or p.netloc != host:
        return False
    path = p.path.lower()
    last = path.rsplit("/", 1)[-1]
    ext = "." + last.rsplit(".", 1)[-1] if "." in last else ""
    return ext in PAGE_EXT


async def probe(pages: list[str], max_pages: int) -> int:
    pr = _Probe()
    host = urlparse(pages[0]).netloc
    queue, seen, found = list(pages), set(), []
    try:
        while queue and len(seen) < max_pages:
            url = urldefrag(queue.pop(0))[0]
            if url in seen:
                continue
            seen.add(url)
            await asyncio.sleep(0.5)   # the scraper's politeness, so a probe never looks like a flood
            try:
                r = await pr.client.get(url)
            except Exception as e:
                print(f"ERR   {url}  {type(e).__name__}: {e}")
                continue
            ctype = r.headers.get("content-type", "")
            if r.status_code != 200 or "html" not in ctype:
                print(f"{r.status_code:<5} {url}  {ctype or '-'} {len(r.content):,} bytes")
                continue
            soup = BeautifulSoup(r.text, "lxml")
            hrefs = [urljoin(str(r.url), a["href"]) for a in soup.find_all("a", href=True)]
            docs = sorted({h for h in hrefs if urlparse(h).path.lower().endswith(DOC_EXTENSIONS)})
            own_docs = [d for d in docs if urlparse(d).netloc == host]
            text_len = len(soup.get_text(" ", strip=True))
            scripts = len(soup.find_all("script"))
            shell = " SCRIPT-SHELL?" if text_len < 400 and scripts else ""
            moved = f"  -> {r.url}" if str(r.url) != url else ""
            print(f"200   {url}{moved}  {len(r.content):,} bytes, {text_len:,} chars of text, "
                  f"{len(hrefs)} links, {len(own_docs)} document links on the site"
                  f"{f' (+{len(docs) - len(own_docs)} elsewhere)' if len(docs) > len(own_docs) else ''}{shell}")
            for d in own_docs[:5]:
                print(f"        {d}")
            if own_docs:
                found.append((url, len(own_docs)))
            # Data a script page loads: a JSON or API address in the page is where the list now lives.
            for m in sorted(set(re.findall(r"""["']([^"']+\.(?:json|php|aspx)(?:\?[^"']*)?)["']""", r.text)))[:5]:
                print(f"        data? {urljoin(str(r.url), m)}")
            for h in hrefs:
                if _is_page(h, host) and urldefrag(h)[0] not in seen:
                    queue.append(h)
    finally:
        await pr.close()

    print(f"\nPages read: {len(seen)} (limit {max_pages}). Pages with document links on the site:")
    for url, n in sorted(found, key=lambda t: -t[1]):
        print(f"  {n:>4}  {url}")
    if not found:
        print("  none. If the home page is a script shell, the list is loaded by script; see the 'data?' lines.")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("targets", nargs="+", help="a portal name (as in the run log) or one or more URLs")
    ap.add_argument("--max", type=int, default=40, help="most pages to read (default 40)")
    a = ap.parse_args()
    if a.targets[0].startswith("http"):
        pages = a.targets
    else:
        cls = _scraper_classes().get(a.targets[0])
        if not cls:
            print(f"No PDF index scraper named {a.targets[0]}. Known: {', '.join(sorted(_scraper_classes()))}")
            return 2
        pages = list(cls.INDEX_PAGES)
    return asyncio.run(probe(pages, a.max))


if __name__ == "__main__":
    sys.exit(main())
