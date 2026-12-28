"""Prüft mit jedem installierten Browser, dass CareerOS eine echte https-Seite über den Vermittler lesen kann."""
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.services import page_renderer  # noqa: E402
from app.services.website_import import html_to_text  # noqa: E402

programs = page_renderer.browsers()
assert programs, "Kein Browser gefunden"
for program in programs:
    started = time.monotonic()
    text = html_to_text(page_renderer._render(program, "https://example.com/#ende"))
    print(f"{program}: {len(text)} Zeichen in {time.monotonic() - started:.1f} s")
    assert "Example Domain" in text, text[:300]
