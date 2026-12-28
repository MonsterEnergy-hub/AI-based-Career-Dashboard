"""Mit dem echten Browser des Rechners, falls vorhanden: Edge oder Chrome auf den Testrechnern von GitHub."""
import http.server
import os
import socket
import threading

import pytest

from app.services import ad_reader, page_renderer, website_import
from test_claude_code import clean, client, override_get_db  # noqa: F401


def test_only_public_https_hosts_pass_the_gate():
    with page_renderer._Server(("127.0.0.1", 0), page_renderer._Gate) as gate:
        threading.Thread(target=gate.serve_forever, daemon=True).start()
        for line in ("CONNECT 127.0.0.1:443", "CONNECT localhost:443", "CONNECT 192.168.1.1:443", "CONNECT 127.0.0.1:8000", "GET http://127.0.0.1:8000/api/profile"):
            with socket.create_connection(gate.server_address, timeout=10) as connection:
                connection.sendall(f"{line} HTTP/1.1\r\n\r\n".encode())
                assert b"403" in connection.recv(100), line
        gate.shutdown()


def test_empty_page_is_rendered_and_a_complete_one_is_not(monkeypatch):
    calls = []
    monkeypatch.setattr(page_renderer, "render", lambda url: calls.append(url) or "<p>" + "Projektleiterin bei Beispiel AG. " * 10 + "</p>")
    monkeypatch.setattr(website_import, "load", lambda url, transport=None: (url, "html", '<div id="root"></div><script src="a.js"></script>'))
    assert "Beispiel AG" in ad_reader.read_links("https://a.ch/#ende")[0]["text"]
    assert client.post("/api/profile-import/link", json={"url": "https://a.ch/#ende"}).status_code == 201
    assert len(calls) == 2
    assert "Fertig" in website_import.readable_text("https://a.ch", "<script></script><p>" + "Fertig. " * 40 + "</p>") and len(calls) == 2


def test_missing_browser_keeps_the_clear_message(monkeypatch):
    monkeypatch.setattr(page_renderer, "browsers", list)
    monkeypatch.setattr(website_import, "load", lambda url, transport=None: (url, "html", "<script></script>"))
    assert "weder Edge noch Chrome" in client.post("/api/profile-import/link", json={"url": "https://a.ch"}).json()["detail"]


@pytest.mark.skipif(not page_renderer.browsers(), reason="kein Browser installiert")
def test_real_browser_builds_the_text_and_cannot_reach_this_computer(monkeypatch, tmp_path):
    hits = []

    class Local(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            hits.append(self.path)
            self.send_response(200)
            self.end_headers()

        def log_message(self, *args):
            pass

    page = tmp_path / "seite.html"
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), Local) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        page.write_text(f'<div id="root"></div><script>fetch("http://127.0.0.1:{server.server_port}/geheim",{{mode:"no-cors"}}).finally(()=>show("fertig"));'
                        'function show(x){document.getElementById("root").textContent="Projektleiterin Zürich "+x}</script>', encoding="utf-8")
        monkeypatch.setattr(page_renderer, "urlsplit", lambda url: type("U", (), {"scheme": "https"}))
        if hasattr(os, "geteuid"):
            monkeypatch.setattr(page_renderer, "EXTRA_ARGUMENTS", ("--no-sandbox",))
        text = website_import.html_to_text(page_renderer.render(page.as_uri()))
        server.shutdown()
    # Der Vermittler antwortet mit 403; entscheidend ist, dass beim lokalen Server nichts ankommt.
    assert text == "Projektleiterin Zürich fertig" and not hits


def test_posting_in_page_data_survives_a_broken_browser(monkeypatch):
    def broken(url):
        raise page_renderer.Failed(page_renderer.NOT_STARTED)

    data = '{"@type":"JobPosting","title":"Projektleiterin","description":"<p>' + "Du leitest Projekte. " * 15 + '</p>"}'
    monkeypatch.setattr(page_renderer, "render", broken)
    monkeypatch.setattr(website_import, "load", lambda url, transport=None: (url, "html", f'<script type="application/ld+json">{data}</script>'))
    assert "Du leitest Projekte" in ad_reader.read_links("https://a.ch/stelle")[0]["text"]
