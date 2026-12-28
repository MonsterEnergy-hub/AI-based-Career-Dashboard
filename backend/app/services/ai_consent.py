"""Dauerhafte Erlaubnis je KI-Verbindung. Ohne ausdrückliches Ja wird keine KI verwendet.

Eine vorhandene Anmeldung (Claude Code, Codex) oder ein Schlüssel in einer Umgebungsvariable
zählt nicht als Erlaubnis. Sie gilt, bis der Nutzer die Verbindung trennt.

Getrennt davon erlaubt der Nutzer, dass eine KI neue Unterlagen ohne Vorschau liest.
"""
from __future__ import annotations

import json
from pathlib import Path

NOT_ALLOWED = "Noch nicht verbunden. CareerOS verwendet diese KI erst, wenn du es erlaubst."

_DOCUMENTS = ":unterlagen"


def _path() -> Path:
    # Erst hier laden: scripts/check_codex_sandbox.py läuft ohne installierte Backend-Pakete.
    from app.core.config import settings

    return settings.data_dir / "ki-freigaben.json"


def _load() -> set[str]:
    try:
        rows = json.loads(_path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return set()
    return {row for row in rows if isinstance(row, str)} if isinstance(rows, list) else set()


def _save(providers: set[str]) -> None:
    path = _path()
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(sorted(providers)), encoding="utf-8")
    temporary.replace(path)


def allowed(provider: str) -> bool:
    return provider in _load()


def allow(provider: str) -> None:
    _save(_load() | {provider})


def reads_documents(provider: str) -> bool:
    rows = _load()
    return provider in rows and provider + _DOCUMENTS in rows


def set_reads_documents(provider: str, auto: bool) -> None:
    rows = _load() - {provider + _DOCUMENTS}
    _save(rows | {provider + _DOCUMENTS} if auto else rows)


def revoke(provider: str) -> None:
    rows = _load()
    if rows & {provider, provider + _DOCUMENTS}:
        _save(rows - {provider, provider + _DOCUMENTS})


def revoke_all() -> None:
    _path().unlink(missing_ok=True)
