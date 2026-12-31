import json
import os
import subprocess
import sys
import threading
import time

import pytest

from app.services import ad_reader, claude_code, cli_process, progress, website_import
from test_claude_code import SUBSCRIPTION, TestingSession, clean, client, fake_cli, override_get_db, profile  # noqa: F401
from app.models.profile import CareerProfile

HIT = {"title": "Projektleiterin Bildung", "company": "A AG", "location": "Zürich", "score": 5, "url": "https://a.ch/1"}
AD = "Projektleiterin Bildung. " + "Du leitest Bildungsprojekte in Zürich. " * 20


@pytest.fixture(autouse=True)
def offline(monkeypatch):
    def load(url, transport=None):
        raise ValueError("offline")
    monkeypatch.setattr(website_import, "load", load)


def ai(monkeypatch, *answers):
    calls = []
    queue = [answer if isinstance(answer, str) else json.dumps(answer) for answer in answers]

    async def complete(system, user, model, *, tools=(), timeout=180):
        calls.append({"system": system, "user": user, "tools": tools})
        return {"content": [{"type": "text", "text": queue.pop(0) if len(queue) > 1 else queue[0]}], "usage": {}}
    monkeypatch.setattr(claude_code, "complete", complete)
    return calls


def pages(monkeypatch, content):
    def load(url, transport=None):
        value = content[url]
        if isinstance(value, Exception):
            raise value
        return url, "html", value
    monkeypatch.setattr(website_import, "load", load)


def digest():
    return client.get("/api/assistant/context").json()["digest"]


def test_unreviewed_profile_is_shown_locally_and_approved_with_one_click(monkeypatch):
    profile(reviewed=False)
    calls = ai(monkeypatch, {"jobs": []})
    preview = client.get("/api/assistant/context").json()
    assert preview["available"] is False and "Projektleitung" in json.dumps(preview, ensure_ascii=False)
    assert "Erika" not in json.dumps(preview)
    body = {"query": "Bildung", "context_digest": preview["digest"]}
    assert client.post("/api/assistant/job-search", json=body).status_code == 409 and not calls
    assert client.post("/api/assistant/context/approve", json={"context_digest": "0" * 64}).status_code == 409
    approved = client.post("/api/assistant/context/approve", json={"context_digest": preview["digest"]}).json()
    assert approved["available"] and approved["digest"] == preview["digest"]
    assert client.post("/api/assistant/job-search", json=body).status_code == 200


def test_filled_questionnaire_counts_without_ai_evaluation(monkeypatch):
    db = TestingSession()
    db.add(CareerProfile(ai_reviewed_for_context=True, ikigai={"interview": {"short": {"completed": True, "answers": {
        "s1": {"question": "Was begeistert dich?", "choices": ["Menschen begleiten"], "own": ""}}}}}))
    db.commit()
    db.close()
    calls = ai(monkeypatch, {"jobs": []})
    assert client.post("/api/assistant/job-search", json={"query": "Bildung", "context_digest": digest()}).status_code == 200
    assert "Menschen begleiten" in calls[0]["user"]


@pytest.mark.parametrize("path", ["job-search", "chat"])
def test_basis_decides_what_leaves_the_device(monkeypatch, path):
    profile()
    calls = ai(monkeypatch, {"jobs": []})

    def ask(basis, context_digest):
        extra = {"query": "Offene Stellen"} if path == "job-search" else {
            "provider": "claude_code", "model": "sonnet", "messages": [{"role": "user", "content": "Offene Stellen"}]}
        return client.post(f"/api/assistant/{path}", json={**extra, "basis": basis, "context_digest": context_digest})

    assert ask("profile", digest()).status_code == 200
    assert "leitet Projekte" in calls[-1]["user"]
    assert ask("ikigai", digest()).status_code == 200
    assert "leitet Projekte" not in calls[-1]["user"] and "Projektleitung" not in calls[-1]["user"]
    assert "Programmleiterin" in calls[-1]["user"] and "unabhängig von meinem Lebenslauf" in calls[-1]["user"]
    # Auch mit gültiger Prüfsumme gilt: ohne Profil heisst ohne Profil.
    for value in (None, digest()):
        assert ask("none", value).status_code == 200
        assert not any(word in calls[-1]["user"] for word in ("leitet Projekte", "Programmleiterin", "profil_kurzfassung", "bereits_gezeigt"))


def test_search_without_approval_is_refused_unless_chosen(monkeypatch):
    profile()
    calls = ai(monkeypatch, {"jobs": []})
    assert client.post("/api/assistant/job-search", json={"query": "Bildung"}).status_code == 422
    assert not calls


def test_ads_are_opened_reassessed_and_closed_ones_dropped(monkeypatch):
    profile()
    closed, unread = {**HIT, "title": "Kursleiterin Sprache", "url": "https://a.ch/2"}, {**HIT, "title": "Programmleiterin", "url": "https://a.ch/3"}
    calls = ai(monkeypatch, {"jobs": [HIT, closed, unread]}, {"jobs": [{"nr": 1, "offen": True, "score": 9, "reason": "Passt laut Inserat."}]})
    pages(monkeypatch, {HIT["url"]: f"<p>{AD}</p>", closed["url"]: website_import.Gone("weg"), unread["url"]: ValueError("gesperrt")})
    result = client.post("/api/assistant/job-search", json={"query": "Bildung", "context_digest": digest()}).json()
    assert result["new"] == 2 and "1 weggelassen" in result["summary"]
    # Wer fremde Texte liest, hat kein Werkzeug.
    assert [call["tools"] for call in calls] == [("WebSearch",), ()] and "Bildungsprojekte" in calls[1]["user"]
    jobs = {job["title"]: job for job in client.get("/api/jobs").json()}
    assert jobs[HIT["title"]]["ai_fit_score"] == 9 and jobs[HIT["title"]]["verification_status"] == "Teilweise verifiziert"
    assert jobs["Programmleiterin"]["ai_fit_score"] == 5 and jobs["Programmleiterin"]["verification_status"] == "Unverifiziert"


def test_structured_ad_is_read_and_expired_one_recognised(monkeypatch):
    def page(valid):
        posting = {"@type": "JobPosting", "title": HIT["title"], "description": f"&lt;p&gt;{AD}&lt;/p&gt;", "validThrough": valid}
        return f'<div id="app"></div><script type="application/ld+json">{json.dumps({"@graph": [posting]})}</script>'
    pages(monkeypatch, {"https://a.ch/1": page("2999-01-01"), "https://a.ch/2": page("2020-01-01")})
    state, text = ad_reader.read_ad("https://a.ch/1", HIT["title"])
    assert state == "gelesen" and "<p>" not in text and "Bildungsprojekte" in text
    assert ad_reader.read_ad("https://a.ch/2", HIT["title"]) == ("weg", "")
    assert ad_reader.read_ad("https://www.linkedin.com/jobs/view/1", "X") == ("ungelesen", "")


def test_chat_reads_a_pasted_link_without_giving_that_text_a_tool(monkeypatch):
    profile()
    calls = ai(monkeypatch, "Antwort")
    pages(monkeypatch, {"https://a.ch/1": f"<p>{AD}</p>", "www.b.ch/karriere": f"<p>{AD}</p>", "https://a.ch/zu": ValueError("Die Seite antwortet zu langsam.")})

    def chat(text):
        assert client.post("/api/assistant/chat", json={"provider": "claude_code", "model": "sonnet", "context_digest": digest(),
                                                        "messages": [{"role": "user", "content": text}]}).status_code == 200
        return calls[-1]
    assert "Bildungsprojekte" in chat("Passt das? https://a.ch/1.")["user"] and calls[-1]["tools"] == ()
    assert "Bildungsprojekte" in chat("www.b.ch/karriere")["user"]
    assert "zu langsam" in chat("https://a.ch/zu")["user"] and calls[-1]["tools"] == ("WebSearch",)
    assert "seiten" not in chat("Hallo")["user"]


def test_career_page_that_needs_scripts_falls_back_to_the_public_job_list(monkeypatch):
    pages(monkeypatch, {"https://jobs.ashbyhq.com/b": "<div id=root></div>"})
    monkeypatch.setattr(ad_reader, "fetch_public_jobs", lambda url: ("Ashby", [{"title": "Kursleiterin Deutsch und Integration", "location": "Zürich", "url": "https://jobs.ashbyhq.com/b/1"}], 200))
    assert "Kursleiterin" in ad_reader.read_links("https://jobs.ashbyhq.com/b")[0]["text"]


def test_process_tree_ends_at_the_time_limit_and_on_cancel(tmp_path):
    # Wie claude.cmd: Das Startskript startet den eigentlichen Prozess, der die Ausgabe offen hält.
    script = "import subprocess,sys; subprocess.run([sys.executable,'-c','import time; print(1,flush=True); time.sleep(60)'])"

    def start(timeout):
        return cli_process.run([sys.executable, "-c", script], input="x", timeout=timeout, cwd=str(tmp_path), env=dict(os.environ), on_line=lambda line: progress.step("search", line))
    began = time.monotonic()
    with pytest.raises(subprocess.TimeoutExpired):
        start(1.5)
    with progress.track("lauf-0001"):
        threading.Timer(1.5, lambda: client.post("/api/assistant/runs/lauf-0001/cancel")).start()
        with pytest.raises(progress.Cancelled):
            start(50)
        # Der Lesethread meldet in dieselbe Anfrage.
        assert client.get("/api/assistant/runs/lauf-0001").json()["steps"] == [{"kind": "search", "detail": "1"}]
    assert time.monotonic() - began < 15
    assert client.get("/api/assistant/runs/lauf-0001").json()["running"] is False


def test_live_output_reports_searches_and_returns_the_last_line(monkeypatch):
    lines = [{"type": "assistant", "message": {"content": [{"type": "tool_use", "name": "WebSearch", "input": {"query": "Projektleitung Zürich"}}]}},
             {"type": "result", "is_error": False, "result": "Fertig", "usage": {}}]
    fake_cli(monkeypatch, SUBSCRIPTION)
    fake = cli_process.run

    def run(arguments, **kwargs):
        if "-p" not in arguments:
            return fake(arguments, **kwargs)
        assert "stream-json" in arguments
        for line in lines:
            kwargs["on_line"](json.dumps(line))
        return subprocess.CompletedProcess(arguments, 0, "\n".join(map(json.dumps, lines)) + "\n", "")
    monkeypatch.setattr(cli_process, "run", run)
    with progress.track(None) as current:
        result = claude_code._complete_sync("S", "U", "sonnet", ("WebSearch",), 5)
    assert result["content"][0]["text"] == "Fertig" and current.steps == [{"kind": "search", "detail": "Projektleitung Zürich"}]


def test_weak_company_job_is_assessed_only_once(monkeypatch):
    profile()
    client.put("/api/assistant/wish-companies", json={"companies": [{"name": "Firma", "career_url": "https://firma.example/jobs"}]})
    ad = "Bildung Backoffice. " + "Du erfasst Daten und pflegst Listen. " * 20
    pages(monkeypatch, {"https://firma.example/jobs": '<a href="/2">Bildung Backoffice</a>', "https://firma.example/2": f"<p>{ad}</p>"})
    calls = ai(monkeypatch, {"jobs": [], "related_terms": ["Leitung Bildung"]}, {"jobs": [{"nr": 1, "offen": True, "score": 3, "reason": "Passt kaum."}]}, {"jobs": []})
    body = {"query": "Bildung", "context_digest": digest()}
    first = client.post("/api/assistant/job-search", json=body).json()
    assert (first["new"], len(first["hidden_ids"]), len(calls)) == (0, 1, 2)
    assert client.post("/api/assistant/job-search", json=body).json()["new"] == 0 and len(calls) == 3


def test_commute_reaches_search_and_review(monkeypatch):
    db = TestingSession()
    db.add(CareerProfile(ai_reviewed_for_context=True, ikigai={"interview": {"demographics": {"mobility_context": "mit ÖV höchstens 45 Min."}, "short": {"completed": True, "answers": {
        "s1": {"question": "Was begeistert dich?", "choices": ["Menschen begleiten"], "own": ""}}}}}))
    db.commit()
    db.close()
    pages(monkeypatch, {"https://a.example/1": "<p>" + "Kursleitung Bildung in Aarau, du leitest Kurse. " * 20 + "</p>"})
    calls = ai(monkeypatch, {"jobs": [{"title": "Kursleitung Bildung", "company": "A", "location": "Aarau", "url": "https://a.example/1", "score": 7}]},
               {"jobs": [{"nr": 1, "offen": True, "score": 7, "reason": "ÖV ca. 40 Min. (geschätzt)."}]})
    assert client.post("/api/assistant/job-search", json={"query": "Bildung", "context_digest": digest()}).status_code == 200
    assert len(calls) == 2 and all("mit ÖV höchstens 45 Min." in call["user"] and "Tür zu Tür" in call["system"] for call in calls)
