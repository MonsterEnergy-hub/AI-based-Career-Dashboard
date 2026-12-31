"""Offene Stellen direkt von einer Firmenseite lesen: ohne KI, ohne Tokens, nur öffentliche Seiten."""
from __future__ import annotations

import re
from html.parser import HTMLParser
from urllib.parse import urldefrag, urljoin

from app.services import page_renderer, website_import
from app.services.ats_sources import fetch_public_jobs, identify_source

MAX_LINKS = 400
_CAREERS = re.compile(r"\b(?:karriere|jobs?|stellen\w*|offene stellen|careers?|vacancies|open positions|join us)\b", re.IGNORECASE)

_ARTICLE = re.compile(r"/(?:news|blog|insights?|stories|story|magazin\w*|medien\w*|press\w*|referenzen|cases?|projekte)/", re.IGNORECASE)


class _Links(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.links: list[tuple[str, str]] = []
        self.href, self.words = "", []

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self._close()
            self.href = dict(attrs).get("href") or ""

    def handle_data(self, data):
        if self.href and data.strip():
            self.words.append(" ".join(data.split()))

    def handle_endtag(self, tag):
        if tag == "a":
            self._close()

    def _close(self) -> None:
        if self.href and self.words and len(self.links) < MAX_LINKS:
            # Das erste Textstück ist meist der Titel, danach folgen Ort und Pensum.
            title = next((word for word in self.words if len(word) > 5), self.words[0])
            self.links.append((title[:300], self.href))
        self.href, self.words = "", []


def _links(address: str, source: str) -> list[dict]:
    parser = _Links()
    parser.feed(source)
    parser.close()
    found = {}
    for title, href in parser.links:
        url = urldefrag(urljoin(address, href))[0]
        if url.startswith("https://") and url.rstrip("/") != address.rstrip("/"):
            found.setdefault(url, {"title": title, "url": url[:1500]})
    return list(found.values())


def _open(url: str) -> tuple[str, list[dict]]:
    address, kind, source = website_import.load(url)
    if kind != "html":
        return address, []
    links = _links(address, source)
    if len(links) < 3 and "<script" in source.lower():
        try:
            links = _links(address, page_renderer.render(address))
        except page_renderer.Failed:
            pass
    return address, links


def open_jobs(career_url: str, wanted) -> list[dict]:
    """Stellen, deren Titel wanted erfüllt. Bekannte Bewerbersysteme über ihre Liste, sonst über die Links der Seite."""
    try:
        identify_source(career_url)
    except ValueError:
        pass
    else:
        _, jobs, status = fetch_public_jobs(career_url)
        if status != 200:
            raise ValueError("Die Stellenliste ist gerade nicht lesbar.")
        return [job for job in jobs if wanted(str(job.get("title") or ""))]

    def fitting(links: list[dict]) -> list[dict]:
        return [link for link in links if len(link["title"]) <= 120 and not _ARTICLE.search(link["url"]) and wanted(link["title"])]

    address, links = _open(career_url)
    hits = fitting(links) if _CAREERS.search(address) else []
    onward = next((link["url"] for link in links if _CAREERS.search(link["title"])), None)
    # Startseite oder Übersicht statt Stellenliste: einmal weiter zu «Karriere» oder «Jobs».
    return hits or (fitting(_open(onward)[1]) if onward else fitting(links))
