import asyncio

import pytest
from fastapi.testclient import TestClient

from app.api.routes import data_safety as data_routes
from app.api.routes import settings as settings_routes
from app.main import app
from app.services import ai_consent, ai_providers, claude_code, codex

client = TestClient(app)


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    ai_consent.revoke_all()
    monkeypatch.setattr(ai_providers, "_keyring", lambda: None)
    for module in (claude_code, codex):
        monkeypatch.setattr(module, "_status_cache", None)


def test_nothing_is_allowed_after_a_fresh_install_or_with_a_broken_file():
    assert not ai_consent.allowed("claude_code")
    ai_consent._path().write_text("kaputt", encoding="utf-8")
    assert not ai_consent.allowed("claude_code")


@pytest.mark.parametrize("module", [claude_code, codex])
def test_existing_login_is_not_used_without_permission(monkeypatch, module):
    def forbidden(*args, **kwargs):
        raise AssertionError("Ohne Erlaubnis darf kein KI-Programm starten.")
    monkeypatch.setattr(module, "_run", forbidden)
    assert module.status(refresh=True)["connected"] is False
    with pytest.raises(RuntimeError, match="erst, wenn du es erlaubst"):
        asyncio.run(module.complete("s", "u", "haiku"))


def test_permission_connects_and_revoking_blocks_despite_cached_status(monkeypatch):
    monkeypatch.setattr(claude_code, "_read_status", lambda: {"installed": True, "connected": True, "message": "ok"})
    assert client.put("/api/providers/claude_code/consent").json()["success"] is True
    assert claude_code.status()["connected"] is True
    assert not ai_consent.allowed("codex")
    assert client.delete("/api/providers/claude_code/consent").status_code == 200
    assert claude_code.status()["connected"] is False


def test_key_from_environment_needs_permission(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "nur-ein-testwert")
    assert ai_providers.get_api_key("gemini") is None
    row = next(item for item in client.get("/api/providers").json() if item["id"] == "gemini")
    assert row["connected"] is False and row["storage"] == "Umgebungsvariable"
    ai_consent.allow("gemini")
    assert ai_providers.get_api_key("gemini") == "nur-ein-testwert"
    client.delete("/api/providers/gemini")
    assert ai_providers.get_api_key("gemini") is None


def test_reset_and_delete_all_withdraw_every_permission(monkeypatch):
    monkeypatch.setattr(settings_routes, "reset_master_knowledge_settings", lambda db: None)
    monkeypatch.setattr(data_routes, "delete_all_local_data", lambda: None)
    ai_consent.allow("claude_code")
    client.post("/api/settings/reset", json={"confirmation": "EINSTELLUNGEN ZURÜCKSETZEN"})
    assert not ai_consent.allowed("claude_code")
    ai_consent.allow("codex")
    client.request("DELETE", "/api/data/all", json={"confirmation": "ALLE DATEN LÖSCHEN"})
    assert not ai_consent.allowed("codex")


def test_unknown_provider_cannot_be_allowed():
    assert client.put("/api/providers/unbekannt/consent").status_code == 422
