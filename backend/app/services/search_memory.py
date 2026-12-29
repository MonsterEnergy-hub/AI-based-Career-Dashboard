"""Was die Suche schon weiss: genutzte Rankings, passende Arbeitgeber und der nächste Schwerpunkt.

Gespeichert unter preferences["search_memory"]; der Eintrag ändert die freigegebene Kurzfassung nicht.
Karriereseiten auf angebundenen Bewerbersystemen liest CareerOS direkt, ohne KI und ohne Tokens.
"""
from __future__ import annotations

import json
import re
from urllib.parse import urlparse

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.company import Company
from app.models.profile import CareerProfile
from app.services.ats_sources import fetch_public_jobs, identify_source
from app.services.seen_jobs import title_key

# Jobplattformen zuerst: Dort stehen die meisten Stellen, auch die mit unerwarteten Titeln.
FOCI = (
    "Jobplattformen wie LinkedIn, Indeed und jobs.ch",
    "Karriereseiten und Bewerbersysteme wie Workday",
    "Rankings und neue Arbeitgeber",
)
_ENGLISH = ("job platforms such as LinkedIn, Indeed and jobs.ch", "careers pages and applicant systems such as Workday", "rankings and new employers")
MAX_EMPLOYERS = 24
MAX_RANKINGS = 8
FEEDS_PER_SEARCH = 4
HITS_PER_SEARCH = 5
MAX_WISHES = 20
WISHES_PER_SEARCH = 6


def load(profile: CareerProfile | None) -> dict:
    saved = (profile.preferences or {}).get("search_memory") if profile else None
    saved = saved if isinstance(saved, dict) else {}
    return {"turn": saved.get("turn") if isinstance(saved.get("turn"), int) else 0,
            "rankings": list(saved.get("rankings") or []), "employers": list(saved.get("employers") or []),
            "wishes_done": list(saved.get("wishes_done") or [])}


def wishes(profile: CareerProfile | None) -> list[dict]:
    """Wunschfirmen des Nutzers, als {name, career_url}."""
    saved = (profile.preferences or {}).get("wish_companies") if profile else None
    return [row for row in saved if isinstance(row, dict) and row.get("name")] if isinstance(saved, list) else []


def wish_turn(memory: dict, companies: list[dict]) -> tuple[list[str], list[str]]:
    """Firmen für diese Suche und die, die danach noch offen sind. Sind alle durch, beginnt die Runde neu."""
    names = [row["name"] for row in companies]
    pending = [name for name in names if name not in memory["wishes_done"]] or names
    return pending[:WISHES_PER_SEARCH], pending[WISHES_PER_SEARCH:]


def focus(memory: dict) -> str:
    return FOCI[memory["turn"] % len(FOCI)]


def english(name: str) -> str:
    return _ENGLISH[FOCI.index(name)]


def for_prompt(memory: dict, companies: list[str] | None = None) -> dict:
    """Nur mitgeben, was dem Schwerpunkt nützt; alles andere kostet Tokens ohne Wirkung."""
    result: dict = {"fokus": focus(memory)}
    if companies:
        result["wunschfirmen"] = companies
    if result["fokus"] == FOCI[2]:
        result["bekannte_rankings"] = memory["rankings"][:MAX_RANKINGS]
    if result["fokus"] != FOCI[0]:
        result["bekannte_arbeitgeber"] = [row["name"] for row in memory["employers"][:12]]
    return result


def after_search(memory: dict, searched: list[str], still_open: list[str]) -> dict:
    """Nächster Schwerpunkt. Bleibt keine Wunschfirma offen, beginnt die Runde neu."""
    return {**memory, "turn": memory["turn"] + 1, "wishes_done": list(dict.fromkeys(memory["wishes_done"] + searched))[-2 * MAX_WISHES:] if still_open else []}


def update(memory: dict, raw: str) -> dict:
    """Neue Rankings und Arbeitgeber aus der Antwort übernehmen; die neuesten stehen vorne."""
    try:
        data = json.loads(raw[raw.index("{"):raw.rindex("}") + 1])
    except ValueError:
        data = {}
    data = data if isinstance(data, dict) else {}
    found = data.get("rankings") if isinstance(data.get("rankings"), list) else []
    rankings = [row.strip()[:120] for row in found if isinstance(row, str) and row.strip()]
    employers: list[dict] = []
    for row in data.get("employers") if isinstance(data.get("employers"), list) else []:
        if isinstance(row, dict) and isinstance(row.get("name"), str) and row["name"].strip():
            url = row.get("career_url")
            url = url.strip()[:300] if isinstance(url, str) and url.startswith("https://") else ""
            employers.append({"name": row["name"].strip()[:120], "career_url": url})
    merged: dict[str, dict] = {}
    for row in employers + memory["employers"]:
        key = row["name"].casefold()
        if key not in merged:
            merged[key] = dict(row)
        elif not merged[key]["career_url"]:
            merged[key]["career_url"] = row["career_url"]
    return {**memory, "rankings": list(dict.fromkeys(rankings + memory["rankings"]))[:MAX_RANKINGS],
            "employers": list(merged.values())[:MAX_EMPLOYERS]}


def _feeds(db: Session, memory: dict, companies: list[dict]) -> list[tuple[str, str]]:
    """Arbeitgeber mit angebundenem Bewerbersystem; pro Suche ein anderer Ausschnitt."""
    rows = [(row["name"], row["career_url"]) for row in companies + memory["employers"] if row.get("career_url")]
    rows += [(c.name, c.career_url) for c in db.scalars(select(Company).where(Company.career_url.is_not(None))).all()]
    usable: dict[str, str] = {}
    for name, url in rows:
        try:
            identify_source(url)
        except ValueError:
            continue
        usable.setdefault(url, name)
    feeds = [(name, url) for url, name in usable.items()]
    if len(feeds) <= FEEDS_PER_SEARCH:
        return feeds
    start = (memory["turn"] * FEEDS_PER_SEARCH) % len(feeds)
    return (feeds + feeds)[start:start + FEEDS_PER_SEARCH]


def _matches(title: str, terms: list[str]) -> bool:
    words = title_key(title)
    return any(key and re.search(rf"(?<!\w){re.escape(key)}", words) for key in map(title_key, terms))


def employer_jobs(db: Session, memory: dict, terms: list[str], region: str, companies: list[dict]) -> list[dict]:
    """Passende Stellen direkt von Karriereseiten: Titel passt zu einem Suchbegriff, Ort zur Region."""
    hits: list[dict] = []
    for company, career_url in _feeds(db, memory, companies):
        try:
            _, jobs, status = fetch_public_jobs(career_url)
        except Exception:  # Eine nicht erreichbare Seite darf die Suche nicht abbrechen.
            continue
        for job in jobs if status == 200 else []:
            title, url, place = str(job.get("title") or ""), str(job.get("url") or ""), job.get("location")
            if not url.startswith("https://") or not _matches(title, terms):
                continue
            if region and place and region.casefold() not in str(place).casefold():
                continue
            hits.append({"title": title[:300], "company": company, "url": url, "host": urlparse(url).hostname,
                         "location": str(place)[:250] if place else None, "score": None, "reason": None,
                         "company_summary": None, "job_summary": (job.get("description") or "")[:600] or None,
                         "employment_percent": job.get("employment_percent"), "work_model": job.get("work_model")})
            if len(hits) >= HITS_PER_SEARCH:
                return hits
    return hits
