import json

import pytest

from app.models import CareerProfile
from app.services import career_pages, radar, search_memory, website_import
from test_claude_code import SUBSCRIPTION, TestingSession, clean, client, fake_cli, override_get_db, profile  # noqa: F401

FEED = [{"title": "Projektleiterin Bildung", "url": "https://jobs.lever.co/b/1", "location": "Zürich"},
        {"title": "Koch", "url": "https://jobs.lever.co/b/2", "location": "Zürich"},
        {"title": "Projektleiterin", "url": "https://jobs.lever.co/b/3", "location": "Genf"}]
FOUND = {"employers": [{"name": "B AG", "career_url": "https://jobs.lever.co/b", "thema": "Kursentwicklung", "grund": "Beispielpreis 2026, Gold", "ort": "Zürich"},
                       {"name": "C AG", "career_url": "https://c.example/jobs"}, {"name": "D AG"}], "rankings": ["Beispielpreis 2026"]}


@pytest.fixture(autouse=True)
def offline(monkeypatch):
    def load(url, transport=None):
        raise ValueError("offline")
    monkeypatch.setattr(website_import, "load", load)


def discover(monkeypatch, calls=None):
    fake_cli(monkeypatch, SUBSCRIPTION, calls=calls, answer=json.dumps(FOUND))
    digest = client.get("/api/assistant/context").json()["digest"]
    return client.post("/api/radar/discover", json={"provider": "claude_code", "model": "sonnet", "context_digest": digest}), digest


def test_radar_finds_reads_and_remembers_companies(monkeypatch):
    profile()
    with TestingSession() as db:
        row = db.query(CareerProfile).one()
        result = {**row.ikigai["synthesis"]["result"], "four_perspectives": {"love": "Lernangebote gestalten"}}
        row.ikigai = {**row.ikigai, "synthesis": {"result": result}}
        db.commit()
    client.put("/api/assistant/wish-companies", json={"companies": [{"name": "Wunsch AG"}]})
    calls = []
    answer, digest = discover(monkeypatch, calls)
    assert answer.status_code == 200 and answer.json()["added"] == 3
    sent = calls[-1][1]["input"]
    # Das Ikigai bestimmt die Themen, der Lebenslauf geht nicht mit.
    assert "Projektleiterin" in sent and "Lernangebote gestalten" in sent and "Wunsch AG" in sent and "leitet Projekte" not in sent and "Erika" not in sent and "PRIVAT" not in sent
    monkeypatch.setattr(career_pages, "fetch_public_jobs", lambda url: ("lever", FEED, 200))
    ai_calls = len(calls)
    rows = {row["name"]: row for row in client.post("/api/radar/check", json={}).json()["companies"]}
    assert len(calls) == ai_calls
    assert [(job["title"], job["new"]) for job in rows["B AG"]["jobs"]] == [("Projektleiterin Bildung", True)] and rows["B AG"]["elsewhere"] == 1
    assert (rows["B AG"]["grund"], rows["B AG"]["thema"]) == ("Beispielpreis 2026, Gold", "Kursentwicklung") and rows["C AG"]["state"] == "unreadable" and rows["D AG"]["state"] == ""
    again = client.post("/api/radar/check", json={}).json()
    assert not any(job["new"] for row in again["companies"] for job in row["jobs"]) and again["checked_at"]
    # Ist die Liste einmal nicht lesbar, bleibt das letzte Ergebnis stehen.
    monkeypatch.setattr(career_pages, "fetch_public_jobs", lambda url: ("lever", [], 503))
    row = next(row for row in client.post("/api/radar/check", json={}).json()["companies"] if row["name"] == "B AG")
    assert row["state"] == "unreadable" and len(row["jobs"]) == 1
    assert client.get("/api/assistant/context").json()["digest"] == digest


def test_kept_jobs_come_only_from_the_radar_and_removed_companies_stay_out(monkeypatch):
    profile()
    discover(monkeypatch)
    monkeypatch.setattr(career_pages, "fetch_public_jobs", lambda url: ("lever", FEED, 200))
    client.post("/api/radar/check", json={})
    job = {"name": "B AG", "url": "https://jobs.lever.co/b/1", "title": "Projektleiterin Bildung"}
    assert client.post("/api/radar/keep", json=job).json()["new"] and not client.post("/api/radar/keep", json=job).json()["new"]
    assert client.post("/api/radar/keep", json={**job, "url": "https://fremd.example/"}).status_code == 404
    assert [row["title"] for row in client.get("/api/jobs").json()] == ["Projektleiterin Bildung"]
    client.post("/api/radar/remove", json={"name": "B AG"})
    answer, _ = discover(monkeypatch)
    assert "B AG" not in [row["name"] for row in answer.json()["companies"]]


def test_radar_needs_approval_and_a_profile(monkeypatch):
    assert client.get("/api/radar").json()["companies"] == [] and client.post("/api/radar/check", json={}).status_code == 409
    profile()
    body = {"provider": "claude_code", "model": "sonnet", "context_digest": "falsch"}
    assert client.post("/api/radar/discover", json=body).status_code == 409


def test_region_may_name_several_places():
    assert search_memory.near("Winterthur", "Zürich, Winterthur") and search_memory.near("8001 Zürich", "Zürich und Umgebung")
    assert not search_memory.near("Genf", "Zürich, Winterthur") and search_memory.near("", "Zürich") and search_memory.near("Genf", "")
    assert "egal aus welchem Berufsfeld" in radar.RADAR_PROMPT and "europäisch oder weltweit" in radar.RADAR_PROMPT and "Firmen hinter den Firmen" in radar.RADAR_PROMPT and "bezahlen" in radar.RADAR_PROMPT
