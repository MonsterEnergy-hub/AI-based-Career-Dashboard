"""Was die Suche schon weiss: genutzte Rankings, passende Arbeitgeber und der nächste Schwerpunkt.

Gespeichert unter preferences["search_memory"]; der Eintrag ändert die freigegebene Kurzfassung nicht.
Karriereseiten liest CareerOS direkt, ohne KI und ohne Tokens.
"""
from __future__ import annotations

import json
import re
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.company import Company
from app.models.profile import CareerProfile
from app.services import career_pages, progress
from app.services.seen_jobs import title_key

# Jobplattformen zuerst: Dort stehen die meisten Stellen, auch die mit unerwarteten Titeln.
FOCI = (
    "Jobplattformen wie LinkedIn, Indeed und jobs.ch",
    "Fachportale und Verbände der Branche",
    "Karriereseiten und Bewerbersysteme wie Workday",
    "Weniger bekannte und neue Arbeitgeber",
)
_ENGLISH = ("job platforms such as LinkedIn, Indeed and jobs.ch", "specialist portals and industry associations",
            "careers pages and applicant systems such as Workday", "lesser-known and new employers")
# So geht jeder Schwerpunkt. Nur der aktuelle geht an die KI; das spart Tokens und gilt auch für eigene Master-Prompts.
HOW = (
    "Frag die Plattformen einzeln ab, mit Domainfilter der Websuche oder site:, zuerst linkedin.com, dann Indeed, dann die grossen Jobportale des Landes, "
    "in der Schweiz jobs.ch, jobup.ch und jobscout24.ch. Filtere nie auf xing.com, das lehnt die Websuche ab.",
    "Finde die Fachportale, Berufsverbände, Branchenmedien und Hochschul-Stellenbörsen, auf denen genau diese Berufe ausgeschrieben werden, und such dort. "
    "Auch Trainee-Programme mit Frist zählen.",
    "Prüf zuerst passende Firmen aus bekannte_arbeitgeber auf ihrer eigenen Karriereseite. Such danach mit Domainfilter: einmal myworkdayjobs.com, einmal zusammen "
    "greenhouse.io, lever.co, ashbyhq.com, personio.de, personio.com, recruitee.com, teamtailor.com, workable.com, smartrecruiters.com und successfactors.eu, in der Schweiz auch refline.ch, dualoo.com und umantis.com.",
    "Finde Arbeitgeber, die dasselbe tun wie die wunschfirmen und die richtungen, vor allem kleine und wenig bekannte: Preisträger, Verbandsmitglieder, Aussteller, "
    "Agentur- und Firmenverzeichnisse, Fachpreise und Rankings zu den Themen aus dem Ikigai, die noch nicht unter bekannte_rankings stehen. Schliess dabei einmal die grossen Jobplattformen aus. "
    "Prüf danach die Karriereseiten der passenden Firmen. Nenne in note Verzeichnis oder Ranking mit Jahr.",
)
# Sagen allein nichts über das Fachgebiet.
_GENERIC = re.compile(r"(?:junior|senior|manag|leit|projekt|project|assist|spe[cz]ial|[ck]oordinat|prakti|trainee|intern|consult|berat|executive|officer|account|fach|mitarbeit|verantwort|support|director)")
_LEGAL = {"ag", "gmbh", "sa", "sarl", "sàrl", "ltd", "inc", "se", "kg", "co", "group", "gruppe", "schweiz", "switzerland"}
MAX_EMPLOYERS = 60
MAX_RANKINGS = 8
FEEDS_PER_SEARCH = 8
HITS_PER_SEARCH = 6
MAX_WISHES = 20
WISHES_PER_SEARCH = 6


def load(profile: CareerProfile | None) -> dict:
    saved = (profile.preferences or {}).get("search_memory") if profile else None
    saved = saved if isinstance(saved, dict) else {}
    return {"turn": saved.get("turn") if isinstance(saved.get("turn"), int) else 0,
            "rankings": list(saved.get("rankings") or []), "employers": list(saved.get("employers") or []),
            "wishes_done": list(saved.get("wishes_done") or []), "wishes_missed": list(saved.get("wishes_missed") or [])}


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
    result: dict = {"fokus": focus(memory), "vorgehen": HOW[memory["turn"] % len(FOCI)]}
    if companies:
        result["wunschfirmen"] = companies
    if result["fokus"] == FOCI[3]:
        result["bekannte_rankings"] = memory["rankings"][:MAX_RANKINGS]
    if result["fokus"] in FOCI[2:]:
        result["bekannte_arbeitgeber"] = [row["name"] for row in memory["employers"][:12]]
    return result


def _was_searched(name: str, queries: list[str]) -> bool:
    words = [word for word in re.findall(r"\w+", name.casefold()) if word not in _LEGAL] or re.findall(r"\w+", name.casefold())
    return any(set(words) <= set(re.findall(r"\w+", query.casefold())) for query in queries)


def really_searched(planned: list[str], queries: list[str]) -> tuple[list[str], list[str]]:
    """Wunschfirmen, die in den echten Suchanfragen vorkommen, und die übergangenen. Ohne Protokoll gilt der Plan."""
    done = [name for name in planned if not queries or _was_searched(name, queries)]
    return done, [name for name in planned if name not in done]


def after_search(memory: dict, searched: list[str], missed: list[str], still_open: list[str]) -> dict:
    """Nächster Schwerpunkt. Übergangene Firmen kommen einmal nochmals dran, damit eine unauffindbare die Liste nicht blockiert."""
    given_up = [name for name in missed if name in memory["wishes_missed"]]
    done = list(dict.fromkeys(memory["wishes_done"] + searched + given_up))
    missed = [name for name in missed if name not in given_up]
    # Bleibt keine Wunschfirma offen, beginnt die Runde neu.
    return {**memory, "turn": memory["turn"] + 1, "wishes_done": done[-2 * MAX_WISHES:] if still_open or missed else [], "wishes_missed": missed}


def suggestions(memory: dict, companies: list[dict]) -> list[dict]:
    """In Suchen entdeckte Firmen, die noch keine Wunschfirmen sind."""
    known = {row["name"].casefold() for row in companies}
    return [row for row in memory["employers"] if row["name"].casefold() not in known][:12]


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
            more = {key: " ".join(row[key].split())[:limit] for key, limit in (("grund", 160), ("thema", 40), ("ort", 80)) if isinstance(row.get(key), str) and row[key].strip()}
            employers.append({"name": row["name"].strip()[:120], "career_url": url, **more})
    merged: dict[str, dict] = {}
    for row in employers + memory["employers"]:
        key = row["name"].casefold()
        if key not in merged:
            merged[key] = dict(row)
        else:
            merged[key].update({field: value for field, value in row.items() if value and not merged[key].get(field)})
    return {**memory, "rankings": list(dict.fromkeys(rankings + memory["rankings"]))[:MAX_RANKINGS],
            "employers": list(merged.values())[:MAX_EMPLOYERS]}


def _feeds(db: Session, memory: dict, companies: list[dict]) -> list[tuple[str, str]]:
    """Karriereseiten von Wunschfirmen und bekannten Arbeitgebern; pro Suche ein anderer Ausschnitt."""
    rows = [(row["name"], row["career_url"]) for row in companies + memory["employers"] if row.get("career_url")]
    rows += [(c.name, c.career_url) for c in db.scalars(select(Company).where(Company.career_url.is_not(None))).all()]
    unique: dict[str, str] = {}
    for name, url in rows:
        if url.startswith("https://"):
            unique.setdefault(url, name)
    feeds = [(name, url) for url, name in unique.items()]
    if len(feeds) <= FEEDS_PER_SEARCH:
        return feeds
    start = (memory["turn"] * FEEDS_PER_SEARCH) % len(feeds)
    return (feeds + feeds)[start:start + FEEDS_PER_SEARCH]


def _ascii(text: str) -> str:
    return unicodedata.normalize("NFKD", text.casefold()).encode("ascii", "ignore").decode()


def _has(words: str, key: str) -> bool:
    return bool(key) and bool(re.search(rf"(?<!\w){re.escape(key)}", words))


def match(title: str, terms: list[str]) -> int:
    """2: ein Suchbegriff steht im Titel. 1: nur ein Themenwort daraus, das muss die KI noch prüfen. 0: passt nicht."""
    words, keys = title_key(title), [title_key(term) for term in terms]
    if any(_has(words, key) for key in keys):
        return 2
    topics = {word for key in keys for word in key.split() if len(word) > 4 and not _GENERIC.match(word)}
    return int(any(_has(words, topic) for topic in topics))


def near(place: object, region: str) -> bool:
    """Ohne Ort oder Region offen lassen; «Zürich, Winterthur» meint beide Orte."""
    parts = [part for part in re.split(r"\s*[,;/()+]\s*|\s+(?:und|oder|and|or)\s+", _ascii(region)) if len(part) > 2]
    return not place or not parts or any(part in _ascii(str(place)) for part in parts)


def employer_jobs(db: Session, memory: dict, terms: list[str], region: str, companies: list[dict]) -> list[dict]:
    """Passende Stellen direkt von Karriereseiten: Titel passt zu einem Suchbegriff, Ort zur Region."""
    feeds = _feeds(db, memory, companies)
    for _, url in feeds:
        progress.step("read", urlparse(url).hostname or "")

    def read(feed: tuple[str, str]) -> list[dict]:
        try:
            return career_pages.open_jobs(feed[1], lambda title: match(title, terms) > 0)
        except Exception:  # Eine nicht erreichbare Seite darf die Suche nicht abbrechen.
            return []

    with ThreadPoolExecutor(FEEDS_PER_SEARCH) as pool:
        pages = list(pool.map(read, feeds))
    hits: list[dict] = []
    for (company, _), jobs in zip(feeds, pages):
        for job in jobs:
            title, url, place = str(job.get("title") or ""), str(job.get("url") or ""), job.get("location")
            if not url.startswith("https://") or not near(place, region):
                continue
            hits.append({"title": title[:300], "company": company, "url": url, "host": urlparse(url).hostname, "direct": True, "sure": match(title, terms) == 2,
                         "location": str(place)[:250] if place else None, "score": None, "reason": None,
                         "company_summary": None, "job_summary": (job.get("description") or "")[:600] or None,
                         "employment_percent": job.get("employment_percent"), "work_model": job.get("work_model")})
    # Fehlt der Ort, verrät ihn oft die Adresse: Bei gleichen Titeln bleibt so die Stelle in der Region.
    place_key = _ascii(region)
    hits.sort(key=lambda hit: (not hit["sure"], bool(place_key) and place_key not in _ascii(hit["url"])))
    # Unklare rücken pro Suche weiter, damit nicht immer dieselben unlesbaren die Plätze belegen.
    sure = [hit for hit in hits if hit["sure"]]
    unclear = hits[len(sure):]
    start = memory["turn"] * HITS_PER_SEARCH % len(unclear) if unclear else 0
    return sure + unclear[start:] + unclear[:start]
