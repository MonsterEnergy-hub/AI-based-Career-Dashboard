"""Angaben aus eigenen Unterlagen ins Karriereprofil übernehmen: Vorschlag, Prüfung, Ergänzung."""
from __future__ import annotations

from time import perf_counter
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.routes.master_knowledge import _create_item, _extract_document, _item_read
from app.api.routes.profile import _snapshot
from app.db.session import get_db
from app.models.master_knowledge import MasterKnowledgeItem
from app.models.profile import CareerProfile, ProfileVersion
from app.services import ai_consent, claude_code, codex, profile_import, website_import
from app.services.ai_orchestrator import prepare_ai_prompt, response_text
from app.services.ai_usage import normalize_usage, record_usage
from app.services.dashboard_chat import private_values
from app.services.job_evaluation import payload_digest
from app.services.privacy import redact_personal_data, require_reviewed_redacted_text

router = APIRouter(prefix="/profile-import", tags=["Profil aus Unterlagen"])


class LinkInput(BaseModel):
    url: str = Field(min_length=4, max_length=1500)


class Entry(BaseModel):
    title: str = Field(default="", max_length=200)
    employer: str = Field(default="", max_length=200)
    period: str = Field(default="", max_length=60)


class ApplyInput(BaseModel):
    full_name: str = Field(default="", max_length=200)
    work_history: list[Entry] = Field(default_factory=list, max_length=profile_import.MAX_ENTRIES)
    education: list[Entry] = Field(default_factory=list, max_length=profile_import.MAX_ENTRIES)
    skills: list[str] = Field(default_factory=list, max_length=100)
    languages: list[str] = Field(default_factory=list, max_length=40)


class AutoInput(BaseModel):
    provider: Literal["claude_code", "codex"]
    model: str = Field(min_length=1, max_length=120)


class AiInput(AutoInput):
    digest: str = Field(min_length=20, max_length=64)
    confirmed_by_user: bool


def _profile(db: Session) -> CareerProfile | None:
    return db.scalar(select(CareerProfile).order_by(CareerProfile.created_at).limit(1))


def _item(db: Session, item_id: str) -> MasterKnowledgeItem:
    item = db.get(MasterKnowledgeItem, item_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Wissenseintrag nicht gefunden.")
    return item


@router.post("/link", status_code=201)
def import_link(data: LinkInput, db: Session = Depends(get_db)):
    """Öffnet die Seite einmal, nur auf Klick. Der Text wird eine lokale Wissensquelle ohne KI-Freigabe."""
    try:
        url, kind, content = website_import.fetch(data.url)
        text = _extract_document("seite.pdf", content) if kind == "pdf" else content.decode()
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    except Exception:
        raise HTTPException(status_code=422, detail="Das PDF unter dieser Adresse konnte nicht gelesen werden.") from None
    if not text.strip():
        raise HTTPException(status_code=422, detail="Das PDF unter dieser Adresse konnte nicht gelesen werden.")
    # Die Adresse kann den Namen enthalten: Sie steht nur im lokalen Feld, das nie an eine KI geht.
    item = _create_item(db, title="Eigene Website", source_type="website", content=text)
    item.original_filename = url[:255]
    db.commit()
    return _item_read(item)


@router.get("/{item_id}")
def suggest(item_id: str, db: Session = Depends(get_db)):
    """Lokale Erkennung ohne KI."""
    item = _item(db, item_id)
    return profile_import.with_known(profile_import.detect(item.original_content, item.source_type), _profile(db))


def _ai_text(db: Session, item: MasterKnowledgeItem) -> tuple[str, dict]:
    """Bereinigte Fassung, zusätzlich ohne den im Lebenslauf erkannten Namen."""
    values = {key: list(rows) for key, rows in private_values(db).items()}
    name = profile_import.detect(item.original_content, item.source_type)["full_name"]
    if name:
        values.setdefault("name", []).append(name)
    return redact_personal_data(item.ai_safe_content, personal_values=values)["redacted_text"], values


@router.get("/{item_id}/ai-preview")
def ai_preview(item_id: str, db: Session = Depends(get_db)):
    text, _ = _ai_text(db, _item(db, item_id))
    return {"text": text, "digest": payload_digest({"unterlage": text})}


@router.post("/{item_id}/ai")
async def suggest_with_ai(item_id: str, data: AiInput, db: Session = Depends(get_db)):
    """Sendet genau die gezeigte Fassung, nur nach Bestätigung. Das Profil selbst geht nicht mit."""
    if not data.confirmed_by_user:
        raise HTTPException(status_code=400, detail="Bitte bestätige die geprüfte Vorschau ausdrücklich.")
    text, values = _ai_text(db, _item(db, item_id))
    if payload_digest({"unterlage": text}) != data.digest:
        raise HTTPException(status_code=409, detail="Die Vorschau hat sich geändert. Bitte prüfe sie erneut.")
    return await _read_with_ai(db, data, text, values)


@router.post("/{item_id}/ai-auto")
async def suggest_automatically(item_id: str, data: AutoInput, db: Session = Depends(get_db)):
    """Ohne Vorschau, nur wenn der Nutzer für diese KI «Alles automatisch lesen» gewählt hat."""
    if not ai_consent.reads_documents(data.provider):
        raise HTTPException(status_code=403, detail="Du hast dieser KI nicht erlaubt, Unterlagen automatisch zu lesen.")
    return await _read_with_ai(db, data, *_ai_text(db, _item(db, item_id)))


async def _read_with_ai(db: Session, data: AutoInput, text: str, values: dict) -> dict:
    """Die zweite Prüfung auf persönliche Angaben bricht auch bei dauerhafter Erlaubnis ab."""
    try:
        require_reviewed_redacted_text(text, confirmed_by_user=True, personal_values=values)
        system, user, full_prompt, _ = prepare_ai_prompt("job_evaluation", profile_import.EXTRACT_PROMPT, {"unterlage": text})
        started = perf_counter()
        connector = codex if data.provider == "codex" else claude_code
        response = await connector.complete(system, user, data.model)
        found = profile_import.parse_ai(response_text(data.provider, response))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from None
    record_usage(db, "profile_import", data.provider, data.model,
                 normalize_usage(data.provider, response, full_prompt, int((perf_counter() - started) * 1000)))
    db.commit()
    return profile_import.with_known(found, _profile(db))


@router.post("/{item_id}/apply")
def apply(item_id: str, data: ApplyInput, db: Session = Depends(get_db)):
    """Ergänzt das Profil um die geprüften Angaben. Vorhandenes bleibt, die KI-Freigabe erlischt."""
    item = _item(db, item_id)
    profile = _profile(db)
    if profile is None:
        profile = CareerProfile(version=0)
        db.add(profile)
        db.flush()
    chosen = data.model_dump()
    chosen["full_name"] = chosen["full_name"].strip()
    new_name = chosen["full_name"] if not profile.full_name else ""
    before = {key: len(getattr(profile, key) or []) for key in ("work_history", "education", "skills", "languages")}
    if not profile_import.merge(profile, chosen):
        db.rollback()
        return {"changed": False, "added": {key: 0 for key in before}}
    profile.version += 1
    profile.ai_reviewed_for_context = False
    db.add(ProfileVersion(profile_id=profile.id, version=profile.version, snapshot=_snapshot(profile),
                          change_note="Angaben aus eigenen Unterlagen übernommen"))
    if new_name:
        # Der Name war beim Hochladen noch unbekannt. Jetzt verschwindet er auch aus der KI-Fassung dieser Unterlage.
        item.private_values = {**(item.private_values or {}), "name": [*(item.private_values or {}).get("name", []), new_name]}
        scan = redact_personal_data(item.original_content, personal_values=item.private_values)
        if scan["redacted_text"] != item.ai_safe_content:
            item.ai_safe_content, item.findings, item.reviewed_for_ai = scan["redacted_text"], scan["findings"], False
    db.commit()
    return {"changed": True, "added": {key: len(getattr(profile, key) or []) - count for key, count in before.items()}}
