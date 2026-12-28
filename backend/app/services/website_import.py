"""Eine vom Nutzer angegebene Seite einmal lesen. Nur öffentliche Web-Adressen, nie das eigene Netz."""
from __future__ import annotations

import ipaddress
import re
import socket
from html import unescape  # noqa: F401 (auch für ad_reader)
from html.parser import HTMLParser
from time import monotonic
from urllib.parse import urljoin, urlsplit

import httpx

from app.services import page_renderer

MAX_BYTES, MAX_REDIRECTS, MAX_SECONDS, MAX_TEXT = 5_000_000, 3, 25, 60_000
MIN_TEXT = 80  # Darunter gilt eine Seite als leer.
TIMEOUT = httpx.Timeout(12.0, connect=6.0)
USER_AGENT = "CareerOS/0.1 (local career research)"
LINKEDIN = ("LinkedIn zeigt Profile nur nach einer Anmeldung, deshalb kann CareerOS den Link nicht lesen. So klappt es trotzdem: "
            "Öffne dein LinkedIn-Profil, klicke auf «Mehr» oder «Ressourcen» und dann auf «Als PDF speichern». Lade die Datei hier als Lebenslauf hoch.")
NOT_PUBLIC = "Bitte gib eine öffentliche Web-Adresse an, zum Beispiel https://meine-seite.ch."
UNREACHABLE = "Die Seite ist nicht erreichbar. Bitte prüfe die Adresse."


class Gone(ValueError):
    """Die Seite gibt es nicht mehr."""


def normalize(url: str) -> str:
    url = url.strip()
    return url if "://" in url else f"https://{url}"


def is_linkedin(url: str) -> bool:
    try:
        host = (urlsplit(normalize(url)).hostname or "").lower()
    except ValueError:
        return False
    return host in ("linkedin.com", "lnkd.in") or host.endswith(".linkedin.com")


def _public_address(host: str, port: int) -> str:
    """Alle Adressen des Namens müssen öffentlich sein. Verbunden wird genau mit der geprüften Adresse."""
    try:
        found = {row[4][0] for row in socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)}
    except (OSError, UnicodeError):
        raise ValueError(UNREACHABLE) from None
    addresses = [ipaddress.ip_address(row.split("%")[0]) for row in found]
    for address in addresses:
        inner = getattr(address, "ipv4_mapped", None) or getattr(address, "sixtofour", None) or address
        if not address.is_global or not inner.is_global or address.is_multicast:
            raise ValueError(NOT_PUBLIC)
    if not addresses:
        raise ValueError(UNREACHABLE)
    return str(min(addresses, key=lambda address: address.version))


def _get(url: str, deadline: float, transport: httpx.BaseTransport | None = None) -> tuple[int, httpx.Headers, bytes]:
    try:
        parts = urlsplit(url)
        host, port = (parts.hostname or "").encode("idna").decode().lower(), parts.port
    except (ValueError, UnicodeError):
        raise ValueError(NOT_PUBLIC) from None
    if parts.scheme not in ("http", "https") or "." not in host or parts.username or port not in (None, 80, 443):
        raise ValueError(NOT_PUBLIC)
    port = port or (443 if parts.scheme == "https" else 80)
    address = _public_address(host, port)
    target = httpx.URL(url).copy_with(host=address, port=port, fragment=None)
    headers = {"Host": host, "User-Agent": USER_AGENT, "Accept": "text/html,application/pdf,text/plain", "Accept-Encoding": "identity"}
    # Ohne Proxy-Umgebung und mit fester Adresse, damit ein zweiter DNS-Aufruf nicht ins eigene Netz führt.
    with httpx.Client(timeout=TIMEOUT, follow_redirects=False, trust_env=False, transport=transport) as client:
        with client.stream("GET", target, headers=headers, extensions={"sni_hostname": host}) as response:
            chunks, size = [], 0
            for chunk in response.iter_bytes(65_536):
                size += len(chunk)
                if size > MAX_BYTES:
                    raise ValueError("Die Seite ist zu gross zum Einlesen.")
                if monotonic() > deadline:
                    raise ValueError("Die Seite antwortet zu langsam.")
                chunks.append(chunk)
            return response.status_code, response.headers, b"".join(chunks)


class _Text(HTMLParser):
    SKIP = {"script", "style", "noscript", "template", "svg", "iframe", "select"}
    BLOCK = {"p", "div", "section", "article", "header", "footer", "main", "nav", "aside", "li", "ul", "ol", "br", "tr", "table",
             "h1", "h2", "h3", "h4", "h5", "h6", "dt", "dd", "hr", "figure", "figcaption", "blockquote", "summary", "details"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.skip: list[str] = []

    def handle_starttag(self, tag, attrs):
        if tag in self.SKIP:
            self.skip.append(tag)
        elif tag in self.BLOCK:
            self.parts.append("\n")
        elif tag in ("td", "th"):
            self.parts.append(" | ")

    def handle_startendtag(self, tag, attrs):
        if tag in self.BLOCK:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in self.skip:
            while self.skip.pop() != tag:
                pass
        elif tag in self.BLOCK:
            self.parts.append("\n")

    def handle_data(self, data):
        if not self.skip:
            self.parts.append(re.sub(r"\s+", " ", data))


def html_to_text(source: str) -> str:
    parser = _Text()
    parser.feed(source)
    parser.close()
    lines = (line.strip().strip("|").strip() for line in "".join(parser.parts).splitlines())
    result: list[str] = []
    for line in lines:
        if line and (not result or result[-1] != line):
            result.append(line)
    # Animierte Titel zerlegen Wörter in einzelne Buchstaben, je einer pro Zeile.
    joined = re.sub(r"(?m)^(?:\w\n){3,}\w$", lambda run: re.sub(r"(?<=[a-zäöüéèà])(?=[A-ZÄÖÜ])", " ", run[0].replace("\n", "")), "\n".join(result))
    return joined


def load(url: str, transport: httpx.BaseTransport | None = None) -> tuple[str, str, str | bytes]:
    """Liefert (Adresse, Art, Inhalt); Art ist «pdf», «html» oder «text»."""
    url, deadline = normalize(url), monotonic() + MAX_SECONDS
    for _ in range(MAX_REDIRECTS + 1):
        if is_linkedin(url):
            raise ValueError(LINKEDIN)
        try:
            status, headers, content = _get(url, deadline, transport)
        except (httpx.HTTPError, httpx.InvalidURL):
            raise ValueError(UNREACHABLE) from None
        if status in (301, 302, 303, 307, 308) and headers.get("location"):
            url = urljoin(url, headers["location"])
            continue
        if status in (401, 403, 429):
            raise ValueError("Die Seite lässt sich nicht automatisch lesen. Kopiere den Text dort und füge ihn hier ein.")
        if status in (404, 410):
            raise Gone(UNREACHABLE)
        if status != 200:
            raise ValueError(UNREACHABLE)
        kind = headers.get("content-type", "").split(";")[0].strip().lower()
        if kind == "application/pdf":
            return url, "pdf", content
        if kind not in ("text/html", "application/xhtml+xml", "text/plain", ""):
            raise ValueError("Unter dieser Adresse liegt weder eine Webseite noch ein PDF.")
        charset = headers.get("content-type", "").partition("charset=")[2].split(";")[0].strip("\"' ") or "utf-8"
        try:
            source = content.decode(charset, errors="replace")
        except LookupError:
            source = content.decode("utf-8", errors="replace")
        return url, "text" if kind == "text/plain" else "html", source
    raise ValueError(UNREACHABLE)


def readable_text(url: str, source: str) -> str:
    """Text einer Seite. Baut sie ihn erst per JavaScript auf, öffnet sie der vorhandene Browser unsichtbar."""
    text = html_to_text(source)
    if len(text) < 200 and "<script" in source.lower():
        try:
            rendered = html_to_text(page_renderer.render(url))
        except page_renderer.Failed:
            if len(text) < MIN_TEXT:
                raise
            return text  # Der kurze Text genügt auch ohne Browser.
        return rendered if len(rendered) > len(text) else text
    return text


def fetch(url: str, transport: httpx.BaseTransport | None = None) -> tuple[str, str, bytes]:
    """Eine Seite als Unterlage lesen: (Adresse, «pdf» oder «text», Inhalt)."""
    url, kind, content = load(url, transport)
    if kind == "pdf":
        return url, kind, content
    text = content if kind == "text" else readable_text(url, content)
    if len(text) < MIN_TEXT:
        raise ValueError("Auf der Seite steht kein lesbarer Text. Kopiere ihn dort und füge ihn hier ein.")
    if len(text) > MAX_TEXT:
        raise ValueError("Die Seite enthält zu viel Text. Gib die Unterseite mit deinem Lebenslauf an.")
    return url, "text", text.encode()
