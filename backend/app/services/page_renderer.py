"""Seiten lesen, die ihren Text erst per JavaScript aufbauen, mit dem Browser, der schon installiert ist.

Edge oder Chrome läuft unsichtbar, einmal, mit leerem Wegwerf-Profil: keine Anmeldungen, Cookies oder Verläufe des
Nutzers. Jede Verbindung geht über einen kleinen Vermittler, der nur öffentliche Adressen zulässt. Skripte der Seite
erreichen so weder CareerOS noch das Heimnetz.
"""
from __future__ import annotations

import os
import select
import shutil
import socket
import socketserver
import subprocess
import sys
import tempfile
import threading
from pathlib import Path
from time import monotonic
from urllib.parse import urlsplit

from app.services import cli_process

MAX_SECONDS, MAX_TRAFFIC, MAX_DOM = 50, 60_000_000, 8_000_000
EXTRA_ARGUMENTS: tuple[str, ...] = ()  # Nur für Tests.
_one_at_a_time = threading.Semaphore(1)


def browsers() -> list[str]:
    if sys.platform == "win32":
        roots = [os.environ.get(name) for name in ("PROGRAMFILES(X86)", "PROGRAMFILES", "LOCALAPPDATA")]
        paths = [Path(root) / tail for tail in ("Microsoft/Edge/Application/msedge.exe", "Google/Chrome/Application/chrome.exe") for root in roots if root]
    elif sys.platform == "darwin":
        paths = [Path(f"/Applications/{name}.app/Contents/MacOS/{name}") for name in ("Google Chrome", "Microsoft Edge")]
    else:
        paths = [Path(found) for name in ("google-chrome", "chromium", "chromium-browser", "microsoft-edge") if (found := shutil.which(name))]
    return [str(path) for path in paths if path.is_file()]


def _open(host: str, port: int) -> socket.socket:
    """Verbindet genau mit der geprüften öffentlichen Adresse."""
    from app.services.website_import import _public_address
    return socket.create_connection((_public_address(host, port), port), timeout=8)


class _Gate(socketserver.StreamRequestHandler):
    timeout = 10

    def handle(self) -> None:
        try:
            method, target, _ = self.rfile.readline(4_096).decode("ascii").split()
            while self.rfile.readline(8_192).strip():
                pass
            host, _, port = target.rpartition(":")
            if method != "CONNECT" or port != "443" or "." not in host:
                raise ValueError
            upstream = _open(host, 443)
        except (ValueError, OSError):
            self.wfile.write(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
            return
        with upstream:
            self.wfile.write(b"HTTP/1.1 200 OK\r\n\r\n")
            sides = {self.connection: upstream, upstream: self.connection}
            while monotonic() < self.server.deadline and self.server.traffic < MAX_TRAFFIC:
                for side in select.select(list(sides), [], [], 1)[0]:
                    data = side.recv(65_536)
                    if not data:
                        return
                    self.server.traffic += len(data)
                    sides[side].sendall(data)


class _Server(socketserver.ThreadingTCPServer):
    daemon_threads = True
    block_on_close = False
    traffic = 0
    deadline = 0.0

    def handle_error(self, request, client_address) -> None:
        pass  # Abgebrochene Verbindungen sind beim Schliessen des Browsers normal.


class Failed(ValueError):
    """Der Browser konnte die Seite nicht liefern; der Text sagt dem Nutzer, warum."""


NO_BROWSER = "Diese Seite baut ihren Text erst im Browser auf, und CareerOS hat weder Edge noch Chrome gefunden. Kopiere den Text dort und füge ihn hier ein."
TOO_SLOW = "Diese Seite baut ihren Text erst im Browser auf, und der Browser wurde nicht rechtzeitig fertig. Versuche es nochmals oder kopiere den Text."
NOT_STARTED = "Diese Seite baut ihren Text erst im Browser auf, und der Browser liess sich nicht unsichtbar starten. Kopiere den Text dort und füge ihn hier ein."


def render(url: str) -> str:
    """HTML der fertig aufgebauten Seite. Klappt es mit Edge nicht, folgt Chrome."""
    programs = browsers()
    if not programs:
        raise Failed(NO_BROWSER)
    reason = NOT_STARTED
    if urlsplit(url).scheme == "https":
        for program in programs[:2]:
            try:
                if found := _render(program, url):
                    return found
            except subprocess.TimeoutExpired:
                reason = TOO_SLOW
            except OSError:
                continue
    raise Failed(reason)


def _render(program: str, url: str) -> str:
    with _one_at_a_time, _Server(("127.0.0.1", 0), _Gate) as gate, \
            tempfile.TemporaryDirectory(prefix="careeros-", ignore_cleanup_errors=True) as folder:
        gate.deadline = monotonic() + MAX_SECONDS
        threading.Thread(target=gate.serve_forever, daemon=True).start()
        arguments = [
            program, "--headless=new", f"--user-data-dir={folder}", f"--proxy-server=http://127.0.0.1:{gate.server_address[1]}",
            # Auch Anfragen an den eigenen Computer müssen durch den Vermittler, der sie ablehnt.
            "--proxy-bypass-list=<-loopback>", "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
            "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-sync", "--disable-background-networking",
            "--disable-component-update", "--disable-gpu", "--mute-audio",
            # Hohes Fenster, damit auch erst beim Scrollen geladene Abschnitte erscheinen.
            "--window-size=1280,12000", "--virtual-time-budget=10000", *EXTRA_ARGUMENTS, "--dump-dom", url,
        ]
        try:
            result = cli_process.run(arguments, input="", timeout=MAX_SECONDS, cwd=folder, env=dict(os.environ))
        finally:
            gate.shutdown()
    return result.stdout if "<" in result.stdout and len(result.stdout) <= MAX_DOM else ""
