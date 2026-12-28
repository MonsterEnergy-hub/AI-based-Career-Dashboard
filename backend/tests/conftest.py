"""Shared pytest fixtures for isolating FastAPI's global dependency overrides."""

import pytest

from app.db.session import get_db
from app.main import app
from app.services import ai_consent


@pytest.fixture(autouse=True)
def isolated_ai_consent(monkeypatch, tmp_path_factory):
    """Nie die echte Freigabedatei anfassen; bestehende Tests laufen mit erlaubten Verbindungen."""
    path = tmp_path_factory.mktemp("freigaben") / "ki-freigaben.json"
    monkeypatch.setattr(ai_consent, "_path", lambda: path)
    for provider in ("claude_code", "codex", "openai", "anthropic", "gemini"):
        ai_consent.allow(provider)


@pytest.fixture(autouse=True)
def use_module_database_override(request):
    """Apply the current test module's database fixture for each test.

    Test modules define their own in-memory SQLite engine and override_get_db.
    Applying that override at test time prevents import order from deciding
    which module's database the shared FastAPI app uses.
    """
    module_override = getattr(request.module, "override_get_db", None)
    if module_override is None:
        yield
        return

    missing = object()
    previous = app.dependency_overrides.get(get_db, missing)
    app.dependency_overrides[get_db] = module_override
    try:
        yield
    finally:
        if previous is missing:
            app.dependency_overrides.pop(get_db, None)
        else:
            app.dependency_overrides[get_db] = previous
