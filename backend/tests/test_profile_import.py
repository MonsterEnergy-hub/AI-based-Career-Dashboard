import json
import time

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.services import claude_code, page_renderer, profile_import, website_import
from app.services.privacy import redact_personal_data

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False)


def override_get_db():
    db = TestingSession()
    try:
        yield db
    finally:
        db.close()


client = TestClient(app)

CV = """Mara Muster
Musterstrasse 12, 8000 Zürich

Berufserfahrung
03/2019 – heute   Projektleiterin, Beispiel AG, Zürich
• Leitung von acht Kundenprojekten 2020 bis 2022
01.2015 - 02.2019 | Sachbearbeiterin | Muster Versicherung
2012–2014 Praktikantin
Stadt Beispielwil

Ausbildung
2009 – 2012 Bachelor of Science in Betriebsökonomie, ZHAW

Kenntnisse
IT: Excel, Jira, Python
Projektmanagement
Sprachen
Deutsch (Muttersprache), Englisch C1
Hobbys
Klettern
"""
LINKEDIN_PDF = """Kontakt
www.linkedin.com/in/mara-muster (LinkedIn)
Top-Kenntnisse
Projektmanagement
Moderation
Languages
Englisch (Professional Working)
Mara Muster
Berufserfahrung
Beispiel AG
5 Jahre 2 Monate
Projektleiterin
März 2019 - Present (5 Jahre 2 Monate)
Zürich, Schweiz
Page 1 of 2
Muster Versicherung
Sachbearbeiterin
Januar 2015 - Februar 2019 (4 Jahre 2 Monate)
Ausbildung
ZHAW
Bachelor of Science, Betriebsökonomie · (2009 - 2012)
"""
REFERENCE = """Beispiel AG, Postfach, 8000 Zürich
Arbeitszeugnis
Frau Mara Muster, geboren am 4. Mai 1990, war vom 1. März 2019 bis
31. August 2022 als Projektleiterin in unserem Unternehmen tätig.
"""


@pytest.fixture(autouse=True)
def fresh(tmp_path, monkeypatch):
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    monkeypatch.setattr(settings, "data_dir", tmp_path)


def add(content, source_type="cv"):
    return client.post("/api/master-knowledge/items", json={"title": "Unterlage", "source_type": source_type, "content": content}).json()["id"]


def rows(found, key="work_history"):
    return [(row["title"], row["employer"], row["period"]) for row in found[key]]


def test_cv_is_read_without_ai():
    found = client.get(f"/api/profile-import/{add(CV)}").json()
    assert found["full_name"] == "Mara Muster"
    assert rows(found) == [
        ("Projektleiterin", "Beispiel AG", "seit 03.2019"),
        ("Sachbearbeiterin", "Muster Versicherung", "01.2015–02.2019"),
        ("Praktikantin", "Stadt Beispielwil", "2012–2014"),
    ]
    assert rows(found, "education") == [("Bachelor of Science in Betriebsökonomie", "ZHAW", "2009–2012")]
    assert found["skills"] == ["Excel", "Jira", "Python", "Projektmanagement"]
    assert found["languages"] == ["Deutsch (Muttersprache)", "Englisch C1"]


def test_linkedin_pdf_layout_puts_company_before_role():
    found = profile_import.detect(LINKEDIN_PDF, "cv")
    assert rows(found) == [
        ("Projektleiterin", "Beispiel AG", "seit 03.2019"),
        ("Sachbearbeiterin", "Muster Versicherung", "01.2015–02.2019"),
    ]
    assert rows(found, "education") == [("Bachelor of Science, Betriebsökonomie", "ZHAW", "2009–2012")]
    assert found["skills"] == ["Projektmanagement", "Moderation"]
    assert found["full_name"] == ""


def test_reference_letter_yields_one_station():
    assert rows(profile_import.detect(REFERENCE, "employment_reference")) == [("Projektleiterin", "Beispiel AG", "03.2019–08.2022")]
    english = "Mara Muster worked from 1 March 2019 to 31 August 2022 as a Project Manager at Example Ltd in Zurich."
    assert rows(profile_import.detect(english, "employment_reference")) == [("Project Manager", "Example Ltd", "03.2019–08.2022")]


def test_single_years_and_language_levels():
    found = profile_import.detect("AUSBILDUNG\n2018 CAS Leadership, HSLU\n2004 – 2007 Lehre als Logistiker EFZ\nSPRACHEN\nDeutsch: Muttersprache", "cv")
    assert rows(found, "education") == [("CAS Leadership", "HSLU", "2018"), ("Lehre als Logistiker EFZ", "", "2004–2007")]
    assert found["languages"] == ["Deutsch Muttersprache"]
    glued = profile_import.detect("Berufserfahrung\n01/2015 – 02/2019 SachbearbeiterinMuster Versicherung\n2012 – 2014 Beraterin, PostFinance", "cv")
    assert rows(glued) == [("Sachbearbeiterin", "Muster Versicherung", "01.2015–02.2019"), ("Beraterin", "PostFinance", "2012–2014")]


def test_long_text_is_read_quickly():
    started = time.monotonic()
    for text in ("a" * 100_000, "1 " * 50_000, "Berufserfahrung\n" + "2019 " * 20_000, "als x " * 20_000, "Berufserfahrung\n" + " " * 100_000 + "x"):
        profile_import.detect(text, "cv")
        profile_import.detect(text, "employment_reference")
    assert time.monotonic() - started < 10


def test_apply_adds_without_overwriting_and_needs_new_approval():
    client.put("/api/profile", json={"work_history": [{"description": "Projektleitung bei Beispiel AG, 2019 bis heute"}], "skills": ["excel"]})
    client.post("/api/master-knowledge/profile/review", json={"confirmed_by_user": True})
    item = add(CV)
    found = client.get(f"/api/profile-import/{item}").json()
    assert [row["known"] for row in found["work_history"]] == [True, False, False]
    assert "Excel" not in found["skills"]
    body = {key: found[key] for key in ("full_name", "skills", "languages")}
    body.update({key: [{name: row[name] for name in ("title", "employer", "period")} for row in found[key]] for key in ("work_history", "education")})
    result = client.post(f"/api/profile-import/{item}/apply", json=body).json()
    assert result["changed"] and result["added"]["work_history"] == 2
    profile = client.get("/api/profile").json()
    assert profile["work_history"][0] == {"description": "Projektleitung bei Beispiel AG, 2019 bis heute"}
    assert profile["work_history"][1]["description"] == "Sachbearbeiterin, Muster Versicherung (01.2015–02.2019)"
    assert profile["version"] == 2 and not profile["ai_reviewed_for_context"]
    assert profile["full_name"] == "Mara Muster"
    # Der Name war vorher unbekannt und verschwindet jetzt aus der KI-Fassung.
    safe = client.get("/api/master-knowledge").json()["items"][0]["ai_safe_content"]
    assert "Mara Muster" not in safe
    assert client.post(f"/api/profile-import/{item}/apply", json=body).json()["changed"] is False


def test_apply_creates_a_profile_and_the_search_sees_the_stations():
    item = add(CV)
    client.post(f"/api/profile-import/{item}/apply", json={"work_history": [
        {"title": "Praktikantin", "employer": "Stadt Beispielwil", "period": "2012–2014"},
        {"title": "Projektleiterin", "employer": "Beispiel AG", "period": "seit 03.2019"}]})
    assert client.get("/api/profile").json()["version"] == 1
    assert client.get("/api/assistant/context").json()["available"] is False
    client.post("/api/master-knowledge/profile/review", json={"confirmed_by_user": True})
    context = client.get("/api/assistant/context").json()["context"]
    assert context["stationen"] == ["Projektleiterin, Beispiel AG (seit 03.2019)", "Praktikantin, Stadt Beispielwil (2012–2014)"]


def test_profile_form_no_longer_deletes_stations():
    client.put("/api/profile", json={"full_name": "A B", "work_history": [{"description": "Station"}], "languages": ["Deutsch"]})
    client.put("/api/profile", json={"full_name": "A B", "skills": ["Excel"]})
    profile = client.get("/api/profile").json()
    assert profile["work_history"] == [{"description": "Station"}] and profile["languages"] == ["Deutsch"] and profile["skills"] == ["Excel"]


def test_ai_gets_only_the_confirmed_redacted_text(monkeypatch):
    sent = []

    async def complete(system, user, model, **_):
        sent.append(system + user)
        return {"content": [{"type": "text", "text": json.dumps({
            "work_history": [{"title": "Projektleiterin", "employer": "Beispiel AG", "period": "seit 03.2019"}, "Unsinn", {"title": 5}],
            "education": None, "skills": ["Excel", 3], "languages": []})}], "usage": {}}

    monkeypatch.setattr(claude_code, "complete", complete)
    item = add(CV)
    preview = client.get(f"/api/profile-import/{item}/ai-preview").json()
    assert "Mara Muster" not in preview["text"] and "Musterstrasse 12" not in preview["text"]
    assert "01.2015 - 02.2019" in preview["text"]
    body = {"provider": "claude_code", "model": "haiku", "digest": preview["digest"], "confirmed_by_user": False}
    assert client.post(f"/api/profile-import/{item}/ai", json=body).status_code == 400
    assert client.post(f"/api/profile-import/{item}/ai", json={**body, "confirmed_by_user": True, "digest": "x" * 64}).status_code == 409
    assert not sent
    found = client.post(f"/api/profile-import/{item}/ai", json={**body, "confirmed_by_user": True})
    assert found.status_code == 200, found.text
    assert rows(found.json()) == [("Projektleiterin", "Beispiel AG", "seit 03.2019")] and found.json()["skills"] == ["Excel"]
    assert len(sent) == 1 and "Mara Muster" not in sent[0]
    assert client.get("/api/profile").json() is None


def test_month_ranges_are_no_phone_numbers_but_birth_dates_stay_hidden():
    text = "Tätig 01.2020 - 03.2023, geboren 31.12.1990, Tel. 079 123 45 67"
    safe = redact_personal_data(text)["redacted_text"]
    assert "01.2020 - 03.2023" in safe and "31.12.1990" not in safe and "079" not in safe


real_get = website_import._get


def web(monkeypatch, handler, address="93.184.216.34"):
    monkeypatch.setattr(website_import.socket, "getaddrinfo", lambda *a, **k: [(2, 1, 6, "", (address, 443))])
    monkeypatch.setattr(website_import, "_get", lambda url, deadline, transport=None: real_get(url, deadline, httpx.MockTransport(handler)))


def test_website_becomes_a_local_unreviewed_source(monkeypatch):
    seen = []
    page = ("<html><head><title>Mara Muster</title><style>x{}</style></head><body><script>secret()</script><h2>Berufserfahrung</h2>"
            "<ul><li>03/2019 – heute <b>Projektleiterin</b>, Beispiel AG</li></ul><p>Kontakt mara@example.com und noch etwas Text dazu.</p></body></html>")

    def handler(request):
        seen.append((request.url.host, request.headers["host"], request.extensions["sni_hostname"]))
        return httpx.Response(200, headers={"content-type": "text/html; charset=utf-8"}, content=page.encode())

    def broken(url):
        raise page_renderer.Failed(page_renderer.NOT_STARTED)

    web(monkeypatch, handler)
    # Kurzer, aber lesbarer Text: Scheitert der Browser, genügt er trotzdem.
    monkeypatch.setattr(page_renderer, "render", broken)
    item = client.post("/api/profile-import/link", json={"url": "mara-muster.ch"}).json()
    assert seen == [("93.184.216.34", "mara-muster.ch", "mara-muster.ch")]
    assert item["source_type"] == "website" and not item["reviewed_for_ai"] and item["original_filename"] == "https://mara-muster.ch"
    assert "secret" not in item["original_content"] and "mara@example.com" not in item["ai_safe_content"]
    assert rows(client.get(f"/api/profile-import/{item['id']}").json()) == [("Projektleiterin", "Beispiel AG", "seit 03.2019")]


@pytest.mark.parametrize("address", ["127.0.0.1", "192.168.1.1", "10.0.0.4", "169.254.169.254", "::1", "::ffff:127.0.0.1", "fd00::1", "100.64.0.1", "0.0.0.0", "224.0.0.1"])
def test_private_addresses_are_never_opened(monkeypatch, address):
    web(monkeypatch, lambda request: pytest.fail("darf nicht verbinden"), address)
    assert client.post("/api/profile-import/link", json={"url": "https://intern.example.com"}).status_code == 422


@pytest.mark.parametrize("url", ["file:///etc/passwd", "ftp://example.com/x", "https://user:pass@example.com", "https://example.com:8000", "http://localhost:3000", "http://[::1", "https://example.com:99999"])
def test_unusual_addresses_are_refused(monkeypatch, url):
    web(monkeypatch, lambda request: pytest.fail("darf nicht verbinden"))
    assert client.post("/api/profile-import/link", json={"url": url}).status_code == 422


def test_redirects_are_checked_again(monkeypatch):
    web(monkeypatch, lambda request: httpx.Response(302, headers={"location": "http://localhost:8000/api/profile"}))
    assert client.post("/api/profile-import/link", json={"url": "https://example.com"}).status_code == 422
    web(monkeypatch, lambda request: httpx.Response(302, headers={"location": "https://www.linkedin.com/in/x"}))
    assert "Als PDF speichern" in client.post("/api/profile-import/link", json={"url": "https://example.com"}).json()["detail"]


@pytest.mark.parametrize("url", ["https://www.linkedin.com/in/mara", "linkedin.com/in/mara", "ch.linkedin.com/in/mara"])
def test_linkedin_is_never_opened_but_explained(monkeypatch, url):
    web(monkeypatch, lambda request: pytest.fail("darf nicht verbinden"))
    response = client.post("/api/profile-import/link", json={"url": url})
    assert response.status_code == 422 and "Als PDF speichern" in response.json()["detail"]


def test_blocked_and_empty_pages_are_explained(monkeypatch):
    web(monkeypatch, lambda request: httpx.Response(403))
    assert "Kopiere den Text" in client.post("/api/profile-import/link", json={"url": "https://example.com"}).json()["detail"]
    web(monkeypatch, lambda request: httpx.Response(200, headers={"content-type": "text/html"}, content=b"<div id=root></div>"))
    assert "kein lesbarer Text" in client.post("/api/profile-import/link", json={"url": "https://example.com"}).json()["detail"]
    web(monkeypatch, lambda request: httpx.Response(200, headers={"content-type": "application/pdf"}, content=b"kein pdf"))
    assert client.post("/api/profile-import/link", json={"url": "https://example.com"}).status_code == 422


def test_portfolio_page_with_period_above_employer_and_role():
    page = """Portfolio_Erika_Muster
Willkommen
Erika Muster
Erfahrung
Apr 2025 – Apr 2026
Verbinden
0Gesellschaften, die ich betreute
Beispiel Schweiz AG, Zürich
Assistentin Personal, 60 %
Beispiel ist ein Beratungskonzern. Ich arbeitete im Team.
Hard Skills
Workday
Mein Fazit: Gute Unterlagen sparen allen im Team viel Zeit und manche Rückfrage.
Feb – Jul 2024
Verbinden
Autohaus Beispielwil
Rezeptionistin
seit 2021
Verbinden
Muster GmbH
Kursleiterin
Ausbildung
Was ich studiere
Sep 2020 – Jul 2023
BSc Psychologie, Hochschule Luzern
Vertiefung in Arbeitspsychologie.
2018 – 2019
Wirtschaft, Universität Zürich
Sprachen
Deutsch, Muttersprache
Ich lese gern, am liebsten draussen.
Kochen"""
    found = profile_import.detect(page, "website")
    assert [(row["title"], row["employer"], row["period"]) for row in found["work_history"]] == [
        ("Assistentin Personal, 60 %", "Beispiel Schweiz AG", "04.2025–04.2026"),
        ("Rezeptionistin", "Autohaus Beispielwil", "02.2024–07.2024"), ("Kursleiterin", "Muster GmbH", "seit 2021")]
    assert [(row["title"], row["employer"]) for row in found["education"]] == [("BSc Psychologie", "Hochschule Luzern"), ("Wirtschaft", "Universität Zürich")]
    assert found["full_name"] == "Erika Muster" and found["languages"] == ["Deutsch"] and found["skills"] == ["Workday"]


def test_animated_title_is_joined():
    assert website_import.html_to_text("<div>E</div><div>r</div><div>i</div><div>k</div><div>a</div><div>M</div><div>u</div><p>Hallo</p>") == "Erika Mu\nHallo"


def test_linkedin_location_below_the_period_is_not_an_employer():
    page = """Experience
Muster
Projektleiterin
2020 - 2023
Zürich, Kanton Zürich, Schweiz
Leitung von Projekten.
Beispiel
Kursleiterin
2018 - 2020
Bern, Kanton Bern, Schweiz"""
    found = profile_import.detect(page, "cv")["work_history"]
    assert [(row["title"], row["employer"]) for row in found] == [("Projektleiterin", "Muster"), ("Kursleiterin", "Beispiel")]


def test_website_saved_as_pdf_with_spaced_headings_and_counters():
    page = """Kachel antippen
0 2 E R FA H R U N G
A P R  2 0 2 4  –  A P R  2 0 2 5
Verbinden
0
Betreute Gesellschaften
Beispiel AG, Zürich
Assistentin
Ein Beratungskonzern.
F E B  –  J U L  2 0 2 3
Verbinden
Autohaus Beispielwil
Rezeptionistin
Sie empfing die Kundschaft.
2 0 2 1  –  2 0 2 2
Verbinden
Muster GmbH
Kursleiterin
0 3 P R O J E K T E
Ein Projekt.
S E P  2 0 1 8  –  J U L  2 0 2 1
0 5 A U S B I L D U N G
Was ich studierte
06
0708
BSc Psychologie, Hochschule Luzern
Vertiefung in Arbeitspsychologie.
2 0 1 7  –  2 0 1 8
Wirtschaft, Universität Zürich"""
    found = profile_import.detect(page, "cv")
    assert [(row["title"], row["employer"], row["period"]) for row in found["work_history"]] == [
        ("Assistentin", "Beispiel AG", "04.2024–04.2025"), ("Rezeptionistin", "Autohaus Beispielwil", "02.2023–07.2023"), ("Kursleiterin", "Muster GmbH", "2021–2022")]
    assert [(row["title"], row["employer"], row["period"]) for row in found["education"]] == [
        ("BSc Psychologie", "Hochschule Luzern", "09.2018–07.2021"), ("Wirtschaft", "Universität Zürich", "2017–2018")]


def test_automatic_reading_needs_the_standing_permission(monkeypatch):
    sent = []

    async def complete(system, user, model, **_):
        sent.append(system + user)
        return {"content": [{"type": "text", "text": '{"work_history": [{"title": "Projektleiterin", "employer": "Beispiel AG", "period": ""}]}'}], "usage": {}}

    monkeypatch.setattr(claude_code, "complete", complete)
    item, body = add(CV), {"provider": "claude_code", "model": "haiku"}
    assert client.post(f"/api/profile-import/{item}/ai-auto", json=body).status_code == 403 and not sent
    assert client.put("/api/providers/claude_code/documents", json={"auto": True}).json() == {"reads_documents": True}
    found = client.post(f"/api/profile-import/{item}/ai-auto", json=body)
    assert found.status_code == 200, found.text
    assert len(sent) == 1 and "Mara Muster" not in sent[0] and "Musterstrasse 12" not in sent[0]
    assert client.get("/api/profile").json() is None
    # Die Erlaubnis gilt nur für diese KI und endet mit der Wahl oder der Verbindung.
    assert client.post(f"/api/profile-import/{item}/ai-auto", json={**body, "provider": "codex"}).status_code == 403
    client.put("/api/providers/claude_code/documents", json={"auto": False})
    assert client.post(f"/api/profile-import/{item}/ai-auto", json=body).status_code == 403
    client.put("/api/providers/claude_code/documents", json={"auto": True})
    client.delete("/api/providers/claude_code/consent")
    assert client.post(f"/api/profile-import/{item}/ai-auto", json=body).status_code == 403
    assert client.put("/api/providers/claude_code/documents", json={"auto": True}).status_code == 409
    client.put("/api/providers/claude_code/consent")
    assert client.post(f"/api/profile-import/{item}/ai-auto", json=body).status_code == 403 and len(sent) == 1


@pytest.mark.parametrize(("filename", "text", "expected"), [
    ("CV_2026.pdf", "Mara", "cv"), ("Arbeitszeugnis Beispiel AG.pdf", "Mara", "employment_reference"), ("scan.pdf", "Zwischenzeugnis\nFrau Muster", "employment_reference"),
    ("kurs.pdf", "Zertifikat\nProjektmanagement", "certificate"), ("scan.pdf", CV, "cv"), ("", "Ich arbeite gern im Team.", "manual"), ("folio.pdf", "Text ohne Stationen. " * 60, "cv"),
])
def test_kind_of_document_is_recognised(filename, text, expected):
    assert profile_import.guess_type(filename, text) == expected


def test_document_needs_no_title_or_kind():
    note = client.post("/api/master-knowledge/items", json={"content": "Ich arbeite gern im Team."}).json()
    assert note["source_type"] == "manual" and note["title"].startswith("Notiz ")
    upload = client.post("/api/master-knowledge/items/upload", files={"file": ("Mein Profil.txt", CV.encode(), "text/plain")}).json()
    assert upload["source_type"] == "cv" and upload["title"] == "Mein Profil"
