"""Startet CareerOS als ein einziges Programm, ohne separates Python oder Node.js.

Die fertig gebaute Oberfläche und die API laufen unter derselben Adresse. Port 3000 bleibt,
damit Browser-Einstellungen aus der bisherigen Installation weiter gelten.
"""
import json
import mimetypes
import os
import socket
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path

HOST = "127.0.0.1"
PORT = 3000
URL = f"http://{HOST}:{PORT}"
PAGES = ("/", "/ikigai-interview", "/einstellungen", "/einstellungen/wissen", "/lebenslauf")


def web_folder() -> Path:
    return Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parents[2])) / "web" / "out"


def create_app(folder: Path):
    from starlette.middleware.trustedhost import TrustedHostMiddleware
    from starlette.staticfiles import StaticFiles

    from app.main import app as api

    # Unter Windows kann die Registry falsche Dateitypen liefern; dann lädt der Browser nichts.
    mimetypes.add_type("text/javascript", ".js")
    mimetypes.add_type("text/css", ".css")

    class Pages(StaticFiles):
        def lookup_path(self, path: str):
            if not Path(path).suffix:
                found = super().lookup_path(path + ".html")
                if found[1]:
                    return found
            return super().lookup_path(path)

        async def get_response(self, path: str, scope):
            response = await super().get_response(path, scope)
            if not scope["path"].startswith("/_next/static/"):
                response.headers["Cache-Control"] = "no-cache"  # Nach einem Update sofort die neue Fassung.
            return response

    pages = TrustedHostMiddleware(Pages(directory=folder, html=True), allowed_hosts=[HOST, "localhost"])

    async def careeros(scope, receive, send):
        is_page = scope["type"] == "http" and not (scope["path"] + "/").startswith("/api/")
        await (pages if is_page else api)(scope, receive, send)

    return careeros


def _get(path: str) -> bytes:
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(URL + path, timeout=3) as response:
        return response.read()


def already_running() -> bool:
    try:
        return json.loads(_get("/api/health")).get("service") == "career-management-api" and b"<html" in _get("/")
    except (OSError, ValueError):
        return False


def port_is_free() -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
        probe.settimeout(1)
        return probe.connect_ex((HOST, PORT)) != 0


def prepare_environment() -> None:
    # Claude Code installiert sich hierhin, Windows trägt den Ordner aber nicht immer in PATH ein.
    os.environ["PATH"] = os.pathsep.join([os.environ.get("PATH", ""), str(Path.home() / ".local" / "bin")])
    if sys.platform == "win32" and getattr(sys, "frozen", False):
        import ctypes

        # Sonst würden Claude Code und Codex die mitgelieferten Bibliotheken von CareerOS laden.
        ctypes.windll.kernel32.SetDllDirectoryW(None)


def say(german: str, english: str) -> str:
    """Das Fenster richtet sich nach der Sprache von Windows; die Oberfläche hat einen eigenen Umschalter."""
    if sys.platform != "win32":
        return german
    import ctypes

    return german if ctypes.windll.kernel32.GetUserDefaultUILanguage() & 0xFF == 0x07 else english


def self_test() -> None:
    """Prüft im fertigen Paket, was beim Packen leicht verloren geht."""
    import docx
    import keyring
    import pypdf  # noqa: F401

    docx.Document()
    backend = keyring.get_keyring()
    if sys.platform == "win32" and "Windows" not in f"{type(backend).__module__}{type(backend).__name__}":
        raise RuntimeError(f"Windows-Anmeldeinformationen nicht erreichbar: {backend}")
    for page in PAGES:
        if b"<html" not in _get(page):
            raise RuntimeError(f"Seite fehlt: {page}")
    _get("/api/profile")


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace", line_buffering=True)
    testing = "--smoke-test" in sys.argv[1:]
    if already_running():
        if testing:
            print("CareerOS läuft bereits, der Test braucht einen freien Port.")
            return 1
        print(say("CareerOS läuft schon. Das Dashboard öffnet sich im Browser.", "CareerOS is already running. The dashboard opens in your browser."))
        webbrowser.open(URL)
        return 0
    if not port_is_free():
        print(say(f"Ein anderes Programm belegt die Adresse {URL}. Beende es und starte CareerOS nochmals.",
                  f"Another program is using the address {URL}. Close it and start CareerOS again."))
        return 1
    print(say("CareerOS startet …", "CareerOS is starting …"))
    prepare_environment()

    import uvicorn

    server = uvicorn.Server(uvicorn.Config(create_app(web_folder()), host=HOST, port=PORT, log_level="warning"))
    result = {"code": 0}

    def when_ready() -> None:
        while not server.started:
            if server.should_exit:
                return
            time.sleep(0.1)
        if testing:
            try:
                self_test()
                print("Selbsttest erfolgreich.")
            except Exception as error:  # Jeder Fehler muss den Paketbau stoppen.
                print(f"Selbsttest fehlgeschlagen: {error!r}")
                result["code"] = 1
            server.should_exit = True
            return
        print(say(f"CareerOS läuft unter {URL}", f"CareerOS is running at {URL}"))
        print(say("Lass dieses Fenster offen. Zum Beenden schliesst du es.", "Keep this window open. Close it to quit."))
        webbrowser.open(URL)

    threading.Thread(target=when_ready, daemon=True).start()
    server.run()
    return result["code"] if server.started else 1


def run() -> None:
    try:
        code = main()
    except Exception as error:
        print(say("CareerOS konnte nicht starten: ", "CareerOS could not start: ") + str(error))
        code = 1
    # Beim Doppelklick schliesst sich das Fenster sonst, bevor man die Meldung lesen kann.
    if code and "--smoke-test" not in sys.argv[1:] and sys.stdin and sys.stdin.isatty():
        input(say("Drücke Enter zum Schliessen.", "Press Enter to close."))
    sys.exit(code)


if __name__ == "__main__":
    run()
