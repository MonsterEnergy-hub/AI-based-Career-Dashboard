import json

import pytest
from sqlalchemy import select

from app.models.application import Application
from app.models.company import Company
from app.models.job import Job
from app.models.master_knowledge import CommitteeMember
from app.services import claude_code
from app.services.trainings import parse_trainings
from tests.test_claude_code import TestingSession, clean, client, override_get_db, profile  # noqa: F401

COURSE = {"title": "CAS Projektmanagement", "provider": "Beispiel Hochschule", "url": "https://schule.example.ch/cas?utm_source=chat",
          "score": 8, "degree": "CAS", "gap": "Agile Methoden", "cost": "CHF 7'500", "reason": "Passt."}


@pytest.fixture
def ai(monkeypatch):
    sent = {"answer": {"trainings": [COURSE], "note": "Termine offen"}}

    async def complete(system, user, model, **options):
        sent.update(system=system, user=json.loads(user[user.index("{"):]), options=options)
        return {"content": [{"type": "text", "text": json.dumps(sent["answer"])}], "usage": {}}
    monkeypatch.setattr(claude_code, "complete", complete)
    return sent


def search(**extra):
    digest = client.get("/api/assistant/context").json()["digest"]
    return client.post("/api/trainings/search", json={"query": "Passende Weiterbildungen", "context_digest": digest, **extra})


def add_job(title, status=None, rating=None):
    db = TestingSession()
    company = db.scalar(select(Company)) or Company(name="Geheime Firma AG", normalized_name="geheime firma ag")
    db.add(company)
    db.flush()
    job = Job(company_id=company.id, title=title, description="Verlangt Scrum. Kontakt: Erika Muster", original_url=f"https://x.example/{title}", user_rating=rating)
    db.add(job)
    db.flush()
    if status:
        db.add(Application(job_id=job.id, status=status, notes="Private Notiz"))
    db.commit()
    db.close()


def test_search_uses_ikigai_committee_and_target_jobs_without_private_data(ai):
    profile()
    add_job("Verfolgt", status="Speichern")
    add_job("Archivierte", status="Archiviert")
    add_job("Gut bewertet", rating=5)
    add_job("Egal")
    result = search()
    assert result.status_code == 200, result.text
    assert result.json()["new"] == 1 and "CAS Projektmanagement" in result.json()["summary"]
    assert ai["options"]["tools"] == ("WebSearch",)
    assert {row["titel"] for row in ai["user"]["zielstellen"]} == {"Verfolgt", "Gut bewertet"}
    assert any(row.startswith("Berufspsychologie") for row in ai["user"]["gremium"])
    assert ai["user"]["profil_kurzfassung"]["richtungen"]
    everything = json.dumps(ai["user"], ensure_ascii=False)
    for private in ("Erika", "Geheime Firma", "Private Notiz", "PRIVAT"):
        assert private not in everything
    assert "bereits_gezeigt" not in ai["user"]
    row = client.get("/api/trainings").json()[0]
    assert (row["url"], row["status"], row["user_rating"]) == ("https://schule.example.ch/cas", "neu", None)
    assert len(client.get("/api/jobs").json()) == 4 and len(client.get("/api/applications").json()) == 2


def test_known_courses_are_not_repeated_and_ratings_count_next_time(ai):
    profile()
    search()
    row = client.get("/api/trainings").json()[0]
    assert client.patch(f"/api/trainings/{row['id']}", json={"user_rating": 5}).json()["status"] == "neu"
    assert client.patch(f"/api/trainings/{row['id']}", json={"status": "ausgeblendet"}).json()["user_rating"] == 5
    ai["answer"] = {"trainings": [{**COURSE, "url": "https://portal.example/anders"}, {**COURSE, "title": "Scrum Kurs"}]}
    again = search().json()
    assert (again["new"], again["known"]) == (1, 1)
    assert ai["user"]["bereits_gezeigt"] == ["CAS Projektmanagement | Beispiel Hochschule"]
    assert ai["user"]["bewertete_weiterbildungen"] == [{"titel": "CAS Projektmanagement", "persoenlich_1_5": 5}]
    assert len({item["url"] for item in client.get("/api/trainings").json()}) == 2


def test_disabled_committee_roles_and_own_rules_are_respected(ai):
    profile()
    search()
    db = TestingSession()
    for member in db.scalars(select(CommitteeMember)):
        member.enabled = member.role_key == "career_strategy"
    db.commit()
    db.close()
    client.post("/api/search-prompts", json={"platform": "training", "prompt_text": "Nur kostenlose Onlinekurse, bitte."})
    search()
    assert len(ai["user"]["gremium"]) == 1 and ai["user"]["gremium"][0].startswith("Karrierestrategie")
    assert ai["user"]["master_prompt"] == "Nur kostenlose Onlinekurse, bitte."


def test_result_is_remembered_in_the_chat(ai):
    profile()
    chat = client.post("/api/assistant/conversations").json()["id"]
    assert search(conversation_id=chat).status_code == 200
    messages = client.get(f"/api/assistant/conversations/{chat}").json()["messages"]
    assert messages[0]["content"].startswith("Weiterbildungen:") and "Score 8/10" in messages[1]["content"]
    assert search(conversation_id="fehlt").status_code == 404


def test_nothing_is_sent_without_approval(ai):
    profile(reviewed=False)
    assert client.post("/api/trainings/search", json={"query": "Passend", "context_digest": "0" * 64}).status_code == 409
    assert "user" not in ai


def test_unusable_answers_and_invalid_updates(ai):
    profile()
    rows = [COURSE, {**COURSE, "url": "javascript:alert(1)"}, {**COURSE, "score": 11}, {**COURSE, "provider": ""}, "Text"]
    assert len(parse_trainings(json.dumps({"trainings": rows}))[0]) == 1
    for raw in ("Leider nichts", "{}", '{"trainings": 3}'):
        with pytest.raises(RuntimeError):
            parse_trainings(raw)
    ai["answer"] = {"falsch": []}
    assert search().status_code == 502
    assert client.patch("/api/trainings/fehlt", json={"status": "gemerkt"}).status_code == 404
    ai["answer"] = {"trainings": [COURSE]}
    training = search().json()["training_ids"][0]
    for bad in ({"status": None}, {"status": "x"}, {"user_rating": 6}):
        assert client.patch(f"/api/trainings/{training}", json=bad).status_code == 422
