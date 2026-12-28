"""Weiterbildungen: Websuche über das eigene Abo, Bewertung und Merkliste."""
from __future__ import annotations

from datetime import datetime
from time import perf_counter
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.routes.assistant import JobSearchInput, _approved_context, _remember
from app.api.routes.opportunities import normalize_url
from app.db.session import get_db
from app.models.assistant_conversation import AssistantConversation
from app.models.training import Training
from app.services import claude_code, codex, progress, trainings
from app.services.ai_orchestrator import prepare_ai_prompt, response_text
from app.services.ai_usage import normalize_usage, record_usage
from app.services.dashboard_chat import master_instructions, private_values, search_context
from app.services.master_knowledge import _sanitize
from app.services.language import say
from app.services.master_prompts import active_prompt
from app.services.seen_jobs import without_tracking

router = APIRouter(prefix="/trainings", tags=["Weiterbildungen"])


class TrainingRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    title: str
    provider: str
    url: str
    degree: str | None
    summary: str | None
    gap: str | None
    duration: str | None
    workload: str | None
    cost: str | None
    start: str | None
    location: str | None
    score: int
    reason: str | None
    status: str
    user_rating: int | None
    discovered_at: datetime


class TrainingUpdate(BaseModel):
    status: Literal["neu", "gemerkt", "ausgeblendet"] | None = None
    user_rating: int | None = Field(default=None, ge=1, le=5)


@router.get("", response_model=list[TrainingRead])
def list_trainings(db: Session = Depends(get_db)):
    return db.scalars(select(Training).order_by(Training.score.desc(), Training.discovered_at.desc())).all()


@router.patch("/{training_id}", response_model=TrainingRead)
def update_training(training_id: str, data: TrainingUpdate, db: Session = Depends(get_db)):
    row = db.get(Training, training_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Weiterbildung nicht gefunden.")
    changes = data.model_dump(exclude_unset=True)
    if changes.get("status", "neu") is None:
        raise HTTPException(status_code=422, detail="Bitte einen gültigen Status wählen.")
    for key, value in changes.items():
        setattr(row, key, value)
    db.commit()
    return row


def _summary(new: list[Training], known: int, note: str) -> str:
    """Kurze Liste für den Chat, damit Rückfragen sich darauf beziehen können."""
    lines = [say("Neu gefunden:", "Newly found:") if new else say("Keine neuen Weiterbildungen gefunden.", "No new courses found.")]
    for row in sorted(new, key=lambda item: -item.score):
        facts = " · ".join(filter(None, (row.degree, row.duration, row.cost)))
        lines.append(f"- **{row.title}**, {row.provider}{f' · {facts}' if facts else ''} · Score {row.score}/10 · {row.url}")
    if known:
        lines.append(say(f"{known} bereits gezeigte ausgeblendet.", f"{known} already shown, hidden."))
    return "\n".join(lines + ([note] if note else []))


@router.post("/search")
async def search_trainings(data: JobSearchInput, db: Session = Depends(get_db)):
    """Läuft nur auf Klick und nur mit dem freigegebenen Profil; Treffer bleiben ungeprüft."""
    with progress.track(data.run_id):
        return await _search_trainings(data, db)


async def _search_trainings(data: JobSearchInput, db: Session) -> dict:
    context = _approved_context(db, data.context_digest or "")
    conversation = db.get(AssistantConversation, data.conversation_id) if data.conversation_id else None
    if data.conversation_id and conversation is None:
        raise HTTPException(status_code=404, detail="Chatverlauf nicht gefunden.")
    profile = search_context(context)
    profile.pop("bewertete_stellen", None)  # Hier zählen Zielstellen und bewertete Weiterbildungen.
    instructions = trainings.TRAINING_PROMPT + master_instructions(db, with_roles=False, for_chat=True)
    payload = {
        "suchauftrag": data.query, "profil_kurzfassung": profile, "zielstellen": trainings.target_jobs(db),
        "bewertete_weiterbildungen": trainings.rated(db), "bereits_gezeigt": trainings.seen(db),
        "gremium": trainings.committee(db), "master_prompt": active_prompt(db, "training"),
    }
    payload = _sanitize({key: value for key, value in payload.items() if value}, private_values(db))
    try:
        system, user, full_prompt, _ = prepare_ai_prompt("job_evaluation", instructions, payload)
        started = perf_counter()
        connector = codex if data.provider == "codex" else claude_code
        response = await connector.complete(system, user, data.model, tools=("WebSearch",), timeout=420)
        found, note = trainings.parse_trainings(response_text(data.provider, response))
    except (RuntimeError, ValueError) as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from None
    record_usage(db, "training_search", data.provider, data.model,
                 normalize_usage(data.provider, response, full_prompt, int((perf_counter() - started) * 1000)))
    found = [{**item, "url": normalize_url(without_tracking(item["url"]))} for item in found]
    new, known = trainings.store(db, found, provider=data.provider, model=data.model)
    summary = _summary(new, known, note)
    if conversation is not None:
        _remember(conversation, f"Weiterbildungen: {data.query}", summary, data.provider, data.model, trainings=[row.id for row in new])
    db.commit()
    return {"training_ids": [row.id for row in new], "new": len(new), "known": known, "note": note, "summary": summary}
