import json

from app.services import search_memory
from app.services.dashboard_chat import SEARCH_PROMPT
from app.services.master_prompts import DEFAULT_PROMPTS
from test_claude_code import SUBSCRIPTION, clean, client, fake_cli, override_get_db, profile  # noqa: F401

HIT = {"title": "Projektleiterin", "company": "A AG", "location": "Zürich", "score": 3, "url": "https://a.ch/1"}
FEED = [{"title": "Projektleiterin Bildung (w/m/d)", "url": "https://jobs.lever.co/b/1", "location": "Zürich"},
        {"title": "Koch", "url": "https://jobs.lever.co/b/2", "location": "Zürich"},
        {"title": "Projektleiterin", "url": "https://jobs.lever.co/b/3", "location": "Genf"}]


def test_hidden_hits_employers_and_direct_jobs(monkeypatch):
    profile()
    client.put("/api/assistant/search-range", json={"score_min": 7, "score_max": 10, "rating_min": 4, "rating_max": 5})
    monkeypatch.setattr(search_memory, "fetch_public_jobs", lambda url: ("lever", FEED, 200))
    calls = []
    answer = {"jobs": [HIT], "rankings": ["Ranking 2026"], "employers": [{"name": "B AG", "career_url": "https://jobs.lever.co/b"}]}
    fake_cli(monkeypatch, SUBSCRIPTION, calls=calls, answer=json.dumps(answer))
    digest = client.get("/api/assistant/context").json()["digest"]

    def search():
        return client.post("/api/assistant/job-search", json={"query": "Bildung", "context_digest": digest}).json()

    first = search()
    assert len(first["hidden_ids"]) == 1 and first["new"] == 1 and "noch ohne Score" in first["summary"]
    titles = {job["title"] for job in client.get("/api/jobs").json()}
    assert titles == {"Projektleiterin", "Projektleiterin Bildung (w/m/d)"}
    assert search_memory.FOCI[0] in calls[-1][1]["input"]
    second = search()
    assert (second["new"], second["hidden_ids"]) == (0, [])
    assert search_memory.FOCI[0] in first["summary"] and search_memory.FOCI[1] in first["summary"]
    assert search_memory.FOCI[1] in calls[-1][1]["input"] and "B AG" in calls[-1][1]["input"]
    assert client.get("/api/assistant/context").json()["digest"] == digest


def test_prompt_only_carries_what_the_focus_needs():
    memory = {"turn": 0, "rankings": ["R 2026"], "employers": [{"name": "B AG", "career_url": ""}]}
    keys = [set(search_memory.for_prompt({**memory, "turn": turn})) for turn in range(4)]
    assert keys[0] == keys[3] == {"fokus", "bekannte_rankings", "bekannte_arbeitgeber"}
    assert keys[1] == {"fokus", "bekannte_arbeitgeber"} and keys[2] == {"fokus"}


def test_one_focus_per_search_also_holds_for_a_saved_master_prompt():
    assert "nur für den Schwerpunkt in fokus" in SEARCH_PROMPT and "höchstens 6 Suchen" in SEARCH_PROMPT
    # Jeder Schwerpunkt aus dem Code ist in der Vorlage beschrieben.
    for name in ("Rankings und neue Arbeitgeber:", "Karriereseiten und Bewerbersysteme:", "Jobplattformen:"):
        assert name in DEFAULT_PROMPTS["search"]


def test_chat_may_search_the_web(monkeypatch):
    profile()
    calls = []
    fake_cli(monkeypatch, SUBSCRIPTION, calls=calls, answer="Gefunden")
    reply = client.post("/api/assistant/chat", json={"provider": "claude_code", "model": "sonnet",
                                                     "messages": [{"role": "user", "content": "Welche Stellen sind offen?"}]})
    assert reply.status_code == 200
    arguments = calls[-1][0]
    assert arguments[arguments.index("--tools") + 1] == "WebSearch" and "--allowedTools" in arguments
