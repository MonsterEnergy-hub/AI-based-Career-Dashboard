"""Firmen-Radar: Liste, Karriereseiten prüfen (ohne KI) und neue Firmen über Rankings finden (mit KI-Abo)."""
from __future__ import annotations

from datetime import date
from time import perf_counter
from typing import Literal
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.routes.assistant import MODEL_ID, RUN_ID, _approved_context, _profile, _store_found
from app.db.session import get_db
from app.models.profile import CareerProfile
from app.services import claude_code, codex, progress, radar, search_memory
from app.services.ai_orchestrator import prepare_ai_prompt, response_text
from app.services.ai_usage import normalize_usage, record_usage
from app.services.dashboard_chat import private_values, search_context, search_terms
from app.services.master_knowledge import _sanitize

router = APIRouter(prefix="/radar", tags=["Firmen-Radar"])


class RunInput(BaseModel):
    run_id: str | None = RUN_ID


class DiscoverInput(RunInput):
    provider: Literal["claude_code", "codex"]
    model: str = Field(pattern=MODEL_ID.pattern)
    context_digest: str = Field(max_length=64)


class CompanyInput(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class KeepInput(CompanyInput):
    url: str = Field(max_length=1500)
    title: str = Field(max_length=300)


def _required(db: Session) -> CareerProfile:
    profile = _profile(db)
    if profile is None:
        raise HTTPException(status_code=409, detail="Bitte zuerst ein Karriereprofil erstellen.")
    return profile


def _save(db: Session, profile: CareerProfile, **changes) -> None:
    db.refresh(profile)  # Während des Lesens kann sich eine Einstellung geändert haben.
    profile.preferences = {**(profile.preferences or {}), **changes}
    db.commit()


@router.get("")
def get_radar(db: Session = Depends(get_db)):
    return radar.view(_profile(db))


@router.post("/check")
def check_radar(data: RunInput, db: Session = Depends(get_db)):
    profile = _required(db)
    shown = search_terms(profile)
    if not shown["terms"]:
        raise HTTPException(status_code=409, detail="Der Radar braucht Jobtitel, nach denen er schauen kann. Fülle zuerst dein Ikigai aus oder trag Zielrollen ins Karriereprofil ein.")
    rows, state = radar.companies(profile), radar.load(profile)
    db.commit()
    with progress.track(data.run_id):
        try:
            state = radar.check(rows, state, shown["terms"], shown["location"])
        except progress.Cancelled as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from None
    db.refresh(profile)
    # Inzwischen Gestrichenes bleibt gestrichen.
    _save(db, profile, radar={**state, "removed": radar.load(profile)["removed"]})
    return radar.view(profile)


@router.post("/discover")
async def discover(data: DiscoverInput, db: Session = Depends(get_db)):
    """Websuche über das Claude- oder ChatGPT-Abo nach Firmen aus Rankings. Nur mit freigegebener Kurzfassung."""
    context, profile = _approved_context(db, data.context_digest), _required(db)
    terms = search_terms(profile)["terms"]
    if not terms:
        raise HTTPException(status_code=409, detail="Der Radar braucht Jobtitel, nach denen er schauen kann. Fülle zuerst dein Ikigai aus oder trag Zielrollen ins Karriereprofil ein.")
    payload = _sanitize({**radar.task(profile, search_context(context), terms), "heute": date.today().isoformat()}, private_values(db))
    before = {row["name"].casefold() for row in radar.companies(profile)}
    with progress.track(data.run_id):
        try:
            system, user, full_prompt, _ = prepare_ai_prompt("job_evaluation", radar.RADAR_PROMPT, payload)
            started = perf_counter()
            connector = codex if data.provider == "codex" else claude_code
            response = await connector.complete(system, user, data.model, tools=("WebSearch",), timeout=420)
            raw = response_text(data.provider, response)
        except (RuntimeError, ValueError) as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from None
    record_usage(db, "job_search", data.provider, data.model, normalize_usage(data.provider, response, full_prompt, int((perf_counter() - started) * 1000)))
    db.commit()
    db.refresh(profile)
    _save(db, profile, search_memory=search_memory.update(search_memory.load(profile), raw))
    result = radar.view(profile)
    return {**result, "added": sum(row["name"].casefold() not in before for row in result["companies"])}


@router.post("/remove")
def remove_company(data: CompanyInput, db: Session = Depends(get_db)):
    profile = _required(db)
    _save(db, profile, radar=radar.remove(radar.load(profile), data.name))
    return radar.view(profile)


@router.post("/keep")
def keep_job(data: KeepInput, db: Session = Depends(get_db)):
    """Eine Stelle aus dem Radar zu «Deine Stellen» legen. Übernommen wird nur, was der Radar selbst gelesen hat."""
    row = next((row for row in radar.view(_profile(db))["companies"] if row["name"] == data.name), None)
    job = next((job for job in row["jobs"] if (job["url"], job["title"]) == (data.url, data.title)), None) if row else None
    if job is None:
        raise HTTPException(status_code=404, detail="Diese Stelle steht nicht mehr im Radar.")
    item = {**job, "location": job["location"] or None, "company": row["name"], "host": urlparse(job["url"]).hostname, "direct": True, "score": None, "reason": None,
            "company_summary": None, "job_summary": None, "employment_percent": None, "work_model": None}
    new, known = _store_found(db, [item], source="Firmenseite", provider=None, model=None)
    return {"job_id": (new + known)[0], "new": bool(new)}
