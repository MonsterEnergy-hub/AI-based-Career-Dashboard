"""Sprache der aktuellen Anfrage. Die Oberfläche schickt sie mit; ohne Angabe gilt Deutsch."""
from __future__ import annotations

from contextvars import ContextVar

_english: ContextVar[bool] = ContextVar("careeros_english", default=False)

# Hängt an jedem KI-Auftrag, wenn die Oberfläche auf Englisch steht. Feldnamen und Zitate müssen gleich bleiben,
# sonst scheitern die Prüfungen der Antwort.
_INSTRUCTION = (
    "\n\nLANGUAGE (overrides any other language instruction above): The user reads English. Write every explanation, summary, "
    "note and chat answer in plain British English, even if the data is in German. Keep JSON field names, fixed values, "
    "exact quotes and evidence, job titles, company names and place names unchanged. "
    "Text that belongs in a CV keeps the language of the source CV."
)


class LanguageMiddleware:
    """Reines ASGI, damit die Sprache auch in den Threads der Endpunkte ankommt."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            _english.set(dict(scope["headers"]).get(b"accept-language", b"")[:2].lower() == b"en")
        await self.app(scope, receive, send)


def is_english() -> bool:
    return _english.get()


def say(german: str, english: str) -> str:
    return english if is_english() else german


def ai_instruction() -> str:
    return _INSTRUCTION if is_english() else ""
