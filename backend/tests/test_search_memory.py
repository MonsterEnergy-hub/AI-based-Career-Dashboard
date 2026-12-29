import json

import pytest
from sqlalchemy import select

from app.models.master_knowledge import CommitteeMember, MasterRule
from app.services import career_pages, search_memory, website_import
from app.services.dashboard_chat import SEARCH_PROMPT, master_instructions, split_chat_jobs
from app.services.master_knowledge import build_master_context
from app.services.master_prompts import DEFAULT_PROMPTS, chat_rules, search_rules
from test_claude_code import SUBSCRIPTION, TestingSession, clean, client, fake_cli, override_get_db, profile  # noqa: F401

HIT = {"title": "Projektleiterin", "company": "A AG", "location": "Zürich", "score": 3, "url": "https://a.ch/1"}
FEED = [{"title": "Projektleiterin Bildung (w/m/d)", "url": "https://jobs.lever.co/b/1", "location": "Zürich"},
        {"title": "Koch", "url": "https://jobs.lever.co/b/2", "location": "Zürich"},
        {"title": "Projektleiterin", "url": "https://jobs.lever.co/b/3", "location": "Genf"}]


@pytest.fixture(autouse=True)
def offline(monkeypatch):
    def load(url, transport=None):
        raise ValueError("offline")
    monkeypatch.setattr(website_import, "load", load)


def test_hidden_hits_employers_and_direct_jobs(monkeypatch):
    profile()
    client.put("/api/assistant/search-range", json={"score_min": 7, "score_max": 10, "rating_min": 4, "rating_max": 5})
    monkeypatch.setattr(career_pages, "fetch_public_jobs", lambda url: ("lever", FEED, 200))
    calls = []
    answer = {"jobs": [HIT], "rankings": ["Ranking 2026"], "employers": [{"name": "B AG", "career_url": "https://jobs.lever.co/b"}, {"name": "C AG"}]}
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
    assert search_memory.FOCI[1] in calls[-1][1]["input"] and "bekannte_arbeitgeber\":" not in calls[-1][1]["input"]
    assert "Neue Firmen entdeckt: C AG." in first["summary"] and "Neue Firmen" not in second["summary"]
    assert [row["name"] for row in client.get("/api/assistant/wish-companies").json()["suggestions"]] == ["B AG", "C AG"]
    search()
    assert search_memory.FOCI[2] in calls[-1][1]["input"] and "B AG" in calls[-1][1]["input"]
    assert client.get("/api/assistant/context").json()["digest"] == digest


def test_prompt_only_carries_what_the_focus_needs():
    memory = {"turn": 0, "rankings": ["R 2026"], "employers": [{"name": "B AG", "career_url": ""}]}
    keys = [set(search_memory.for_prompt({**memory, "turn": turn})) for turn in range(5)]
    assert keys[0] == keys[1] == keys[4] == {"fokus", "vorgehen"}
    assert keys[2] == {"fokus", "vorgehen", "bekannte_arbeitgeber"} and keys[3] == {"fokus", "vorgehen", "bekannte_rankings", "bekannte_arbeitgeber"}
    assert len(search_memory.HOW) == len(search_memory.FOCI) == len(search_memory._ENGLISH)


def test_one_focus_per_search_also_holds_for_a_saved_master_prompt():
    assert "nur für den Schwerpunkt in fokus" in SEARCH_PROMPT and "höchstens 6 Suchen" in SEARCH_PROMPT
    # Jeder Schwerpunkt aus dem Code ist in der Vorlage beschrieben.
    for name in ("Weniger bekannte und neue Arbeitgeber:", "Karriereseiten und Bewerbersysteme:", "Fachportale und Verbände:", "Jobplattformen:"):
        assert name in DEFAULT_PROMPTS["search"]


def test_chat_knows_search_rules_and_shown_jobs_only_when_useful(monkeypatch):
    profile()
    calls = []
    fake_cli(monkeypatch, SUBSCRIPTION, calls=calls, answer=json.dumps({"jobs": [HIT]}))
    digest = client.get("/api/assistant/context").json()["digest"]
    client.post("/api/assistant/job-search", json={"query": "Bildung", "context_digest": digest})

    def ask(text, approved=digest):
        body = {"provider": "claude_code", "model": "sonnet", "context_digest": approved, "messages": [{"role": "user", "content": text}]}
        assert client.post("/api/assistant/chat", json=body).status_code == 200
        return calls[-1][1]["input"]

    sent = ask("Welche Stellen sind noch offen?")
    assert "Projektleiterin | A AG | Zürich" in sent and "Bewerte streng" in sent and "fokus" not in sent
    for other in (ask("Was sind meine Stärken?"), ask("Welche Stellen sind noch offen?", None)):
        assert "bereits_gezeigt" not in other and "suchregeln" not in other


def test_chat_rules_drop_only_the_focus_step():
    rules = chat_rules(DEFAULT_PROMPTS["search"])
    assert "fokus" not in rules and "Workday" not in rules
    assert "1. Zeig mir" in rules and "3. Leite" in rules and "6. Bewerte" in rules
    assert chat_rules("Nur Zürich.\n- Kein Verkauf") == "Nur Zürich.\n- Kein Verkauf"


def test_chat_leaves_out_rules_without_effect_unless_edited():
    db = TestingSession()
    everything, chat = master_instructions(db), master_instructions(db, for_chat=True)
    assert "Datenschutz vor jeder" in everything and "Datenschutz vor jeder" not in chat and "Master-Wissen verbindlich" not in chat
    assert "Ikigai und Motivation" in chat and "Wahrheitsgetreue" in chat
    rule = db.scalar(select(MasterRule).where(MasterRule.rule_key == "privacy"))
    original, rule.instructions = rule.instructions, "Nenne nie meinen Arbeitgeber."
    db.commit()
    assert "Nenne nie meinen Arbeitgeber." in master_instructions(db, for_chat=True)
    rule.instructions = original
    db.commit()
    db.close()


def test_chat_may_search_the_web(monkeypatch):
    profile()
    calls = []
    fake_cli(monkeypatch, SUBSCRIPTION, calls=calls, answer="Gefunden")
    reply = client.post("/api/assistant/chat", json={"provider": "claude_code", "model": "sonnet",
                                                     "messages": [{"role": "user", "content": "Welche Stellen sind offen?"}]})
    assert reply.status_code == 200
    arguments = calls[-1][0]
    assert arguments[arguments.index("--tools") + 1] == "WebSearch" and "--allowedTools" in arguments


def test_jobs_from_the_chat_become_cards_and_return_with_the_conversation(monkeypatch):
    profile()
    calls = []
    job = {"title": "Kursleiterin", "company": "Chat AG", "location": "Bern", "url": "https://chat.example.com/1", "score": 7, "reason": "Passt, Pensum offen."}
    fake_cli(monkeypatch, SUBSCRIPTION, calls=calls, answer="Eine passt gut.\n```stellen\n" + json.dumps({"jobs": [job, {"title": "Ohne Link"}]}) + "\n```")
    conversation = client.post("/api/assistant/conversations").json()["id"]
    body = {"provider": "claude_code", "model": "sonnet", "conversation_id": conversation, "messages": [{"role": "user", "content": "Welche Stellen sind offen?"}]}
    reply = client.post("/api/assistant/chat", json=body).json()
    assert len(reply["job_ids"]) == 1 and reply["answer"].startswith("Eine passt gut.") and "```" not in reply["answer"]
    # Dieselbe Stelle nochmals: dieselbe Karte, kein zweiter Eintrag.
    assert client.post("/api/assistant/chat", json=body).json()["job_ids"] == reply["job_ids"]
    assert client.get("/api/assistant/conversations/" + conversation).json()["messages"][1]["ids"] == reply["job_ids"]
    # Die KI erhält für Rückfragen den Text, aber keine internen Kennungen.
    assert "Kursleiterin" in calls[-1][1]["input"] and reply["job_ids"][0] not in calls[-1][1]["input"]


def test_unreadable_job_block_is_reported():
    text, jobs = split_chat_jobs("Hier:\n```stellen\n{kaputt")
    assert jobs == [] and text.startswith("Hier:") and "nicht als Karten" in text
    assert split_chat_jobs("Nur Text") == ("Nur Text", [])


def test_chat_sends_few_roles_but_keeps_the_users_own():
    db = TestingSession()
    chat = master_instructions(db, for_chat=True)
    assert "Senior Recruiter" in chat and "Karrierestrategie" in chat and chat.count("\n- ") < master_instructions(db).count("\n- ") - 9
    assert "Medienpsychologie" not in chat and "Master-Wissen" not in chat and "Sag offen" in chat
    members = db.scalars(select(CommitteeMember)).all()
    media = next(row for row in members if row.role_key == "media_psychology")
    original, media.instructions = media.instructions, "Achte auf meine Medienarbeit."
    db.commit()
    assert "Medienpsychologie" in master_instructions(db, for_chat=True)
    # Nur eine andere Rolle aktiv: Sie gilt, auch unverändert.
    media.instructions = original
    for row in members:
        row.enabled = row is media
    db.commit()
    assert "Medienpsychologie" in master_instructions(db, for_chat=True)
    for row in members:
        row.enabled = True
    db.commit()
    db.close()


def test_wish_companies_are_searched_in_turns_and_gaps_are_named(monkeypatch):
    profile()
    names = [f"Wunsch {number}" for number in range(8)]
    approved = client.get("/api/assistant/context").json()["digest"]
    saved = client.put("/api/assistant/wish-companies", json={"companies": [{"name": name} for name in [*names, "wunsch 0"]]})
    assert [row["name"] for row in saved.json()["companies"]] == names
    assert client.get("/api/assistant/context").json()["digest"] == approved
    calls = []
    fake_cli(monkeypatch, SUBSCRIPTION, calls=calls, answer=json.dumps({"jobs": [HIT]}))

    def search(**extra):
        return client.post("/api/assistant/job-search", json={"query": "Marke", "context_digest": approved, **extra}).json()["summary"]

    first = search()
    sent = calls[-1][1]["input"]
    assert "Wunsch 5" in sent and "Wunsch 6" not in sent
    assert "Noch nicht durchsucht: Wunsch 6, Wunsch 7, " + search_memory.FOCI[1] in first and "Job-Alarm" in first
    # Ohne Profil gehen keine Wunschfirmen mit, und die Runde bleibt stehen.
    search(basis="none")
    assert "Wunsch " not in calls[-1][1]["input"]
    third = search()
    assert "Wunsch 6" in calls[-1][1]["input"] and "Wunsch 5" not in calls[-1][1]["input"]
    assert third.count("Wunsch 7") == 1 and search_memory.FOCI[3] in third
    search()
    assert "Wunsch 0" in calls[-1][1]["input"]


def test_profile_form_keeps_wish_companies_and_other_ai_features_do_not_get_them():
    profile()
    client.put("/api/assistant/wish-companies", json={"companies": [{"name": "Wunsch AG", "career_url": "https://jobs.lever.co/w"}]})
    client.put("/api/profile", json={"preferences": {"location": "Bern"}})
    assert client.get("/api/assistant/wish-companies").json()["companies"][0]["name"] == "Wunsch AG"
    db = TestingSession()
    assert "Wunsch AG" not in json.dumps(build_master_context(db, local_preview=True), default=str)
    assert search_memory._feeds(db, search_memory.load(None), [{"name": "Wunsch AG", "career_url": "https://jobs.lever.co/w"}])[0][0] == "Wunsch AG"
    db.close()


def test_wish_companies_are_checked():
    profile()
    for wrong in ({"name": " "}, {"name": "A", "career_url": "javascript:alert(1)"}):
        assert client.put("/api/assistant/wish-companies", json={"companies": [wrong]}).status_code == 422


def test_a_company_only_counts_when_its_name_was_really_searched():
    planned = ["Beispiel Consulting AG", "On", "Muster GmbH"]
    done, missed = search_memory.really_searched(planned, ["Beispiel Consulting Zürich Jobs", "On Zürich Jobs (linkedin.com)", "Montag Kommunikation"])
    assert (done, missed) == (["Beispiel Consulting AG", "On"], ["Muster GmbH"])
    assert search_memory.really_searched(planned, []) == (planned, [])
    memory = search_memory.after_search(search_memory.load(None), done, missed, [])
    assert search_memory.wish_turn(memory, [{"name": name} for name in planned]) == (["Muster GmbH"], [])
    # Zweimal übergangen: Die Runde geht trotzdem weiter.
    assert search_memory.after_search(memory, [], missed, ["Rest AG"])["wishes_done"] == planned


def test_a_missing_circle_limits_the_score_and_reaches_the_card(monkeypatch):
    profile()
    circles = {"begeistert": "ja", "koennen": "teils", "welt": "nein", "bezahlt": "erfunden"}
    fake_cli(monkeypatch, SUBSCRIPTION, answer=json.dumps({"jobs": [{**HIT, "score": 9, "kreise": circles}, {**HIT, "title": "Leiterin", "url": "https://a.ch/2", "kreise": "kaputt"}]}))
    digest = client.get("/api/assistant/context").json()["digest"]
    client.post("/api/assistant/job-search", json={"query": "Marke", "context_digest": digest})
    jobs = {job["title"]: job for job in client.get("/api/jobs").json()}
    assert jobs["Projektleiterin"]["ai_fit_score"] == 6
    assert jobs["Projektleiterin"]["ai_fit_details"] == {"circles": {"begeistert": "ja", "koennen": "teils", "welt": "nein"}}
    assert jobs["Leiterin"]["ai_fit_details"] is None


def test_search_sends_the_focus_list_only_when_edited():
    template = DEFAULT_PROMPTS["search"]
    assert "Fachportale" not in search_rules(template) and "6. Bewerte" in search_rules(template)
    assert search_rules(template + "\nNur Zürich.") == template + "\nNur Zürich."


def test_own_careers_pages_are_read_without_ai(monkeypatch):
    pages = {"https://firma.example/": '<a href="/ueber">Über uns</a><a href="/karriere"><span>Offene Stellen</span></a><a href="#x">Oben</a><a href="/news/1">Event Manager des Jahres</a>',
             "https://firma.example/karriere": '<a href="/job/1"><h3>Marketing &amp; Events Coordinator</h3><p>Zürich</p></a><a href="/job/2">Koch</a>'
                                              '<a href="javascript:alert(1)">Events</a><a href="http://firma.example/3">Events alt</a>'}
    monkeypatch.setattr(website_import, "load", lambda url, transport=None: (url, "html", pages[url]))
    terms = ["Event Manager", "Brand Strategist"]
    hits = career_pages.open_jobs("https://firma.example/", lambda title: search_memory.match(title, terms) > 0)
    assert hits == [{"title": "Marketing & Events Coordinator", "url": "https://firma.example/job/1"}]
    assert [search_memory.match(title, terms) for title in ("Senior Event Manager", "Events Coordinator", "Account Manager", "Strategist")] == [2, 1, 0, 1]


def test_shown_and_unclear_company_jobs_cost_no_review(monkeypatch):
    profile()
    client.put("/api/assistant/wish-companies", json={"companies": [{"name": "Firma", "career_url": "https://firma.example/jobs"}]})
    # Dieselbe Stelle an zwei Orten: Der Ort steht nur in der Adresse, die Region kommt zuerst.
    page = '<a href="/berlin/1">Projektleiterin Bildung</a><a href="/zurich/1">Projektleiterin Bildung</a><a href="/2">Bildung Backoffice</a>'
    monkeypatch.setattr(website_import, "load", lambda url, transport=None: (url, "html", page) if url.endswith("/jobs") else (_ for _ in ()).throw(ValueError("offline")))
    calls = []
    fake_cli(monkeypatch, SUBSCRIPTION, calls=calls, answer=json.dumps({"jobs": [HIT], "related_terms": ["Projektleiterin Bildung"]}))
    digest = client.get("/api/assistant/context").json()["digest"]
    first = client.post("/api/assistant/job-search", json={"query": "Bildung", "context_digest": digest}).json()
    # Der klare Titel erscheint ohne Score; das blosse Themenwort ohne lesbares Inserat nicht.
    jobs = client.get("/api/jobs").json()
    assert {job["title"] for job in jobs} == {"Projektleiterin", "Projektleiterin Bildung"} and first["new"] == 2
    assert any("/zurich/" in job["original_url"] for job in jobs)
    second = client.post("/api/assistant/job-search", json={"query": "Bildung", "context_digest": digest}).json()
    assert (second["new"], second["known"]) == (0, 1)
