"""Englische Fassung: Meldungen, KI-Aufträge und Vorlagen folgen der Sprache der Oberfläche."""
import ast
import json
import re
from pathlib import Path

import pytest

from app.main import app
from app.services import master_prompts
from tests.test_trainings import ai, clean, client, override_get_db, profile, search  # noqa: F401

ROOT = Path(__file__).resolve().parents[2]
ENGLISH = json.loads((ROOT / "web/lib/i18n/en.json").read_text(encoding="utf-8"))
EN = {"Accept-Language": "en"}


def _text(node):
    """Liest feste und zusammengesetzte Texte; Platzhalter werden zu {0}, {1} …"""
    count = iter(range(20))
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    if isinstance(node, ast.JoinedStr):
        return "".join(part.value if isinstance(part, ast.Constant) else f"{{{next(count)}}}" for part in node.values)
    return None


def test_every_error_message_has_an_english_version():
    # Selbsttest beim Bauen und Meldungen, die nie in der Oberfläche landen.
    internal = {"desktop.py", "privacy.py"}
    missing = []
    for path in (ROOT / "backend/app").rglob("*.py"):
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if not (isinstance(node, ast.Call) and re.search(r"(Error|Exception)$", ast.unparse(node.func))):
                continue
            for value in [*node.args, *(item.value for item in node.keywords if item.arg == "detail")]:
                text = _text(value)
                if path.name not in internal and text != "Invalid model-list shape" and text and re.search(r"[A-Za-zÄÖÜäöü]{3}.* ", text) and re.sub(r"\s+", " ", text.strip()) not in ENGLISH:
                    missing.append(f"{path.name}:{node.lineno} {text}")
    print("\n".join(missing))
    assert missing == []


@pytest.mark.parametrize("header, english", [("en", True), ("en-GB,de;q=0.5", True), ("de", False), ("de-CH,en;q=0.8", False), (None, False)])
def test_prompt_templates_follow_the_language(header, english):
    result = client.get("/api/search-prompts/defaults", headers={"Accept-Language": header} if header else {"Accept-Language": ""}).json()
    assert ("Find current job openings" in result["search"]) is english
    assert set(result) == set(master_prompts.DEFAULT_PROMPTS)


def test_english_templates_keep_the_field_names_the_ai_receives():
    for kind, german in master_prompts.DEFAULT_PROMPTS.items():
        english = master_prompts.ENGLISH_PROMPTS[kind]
        assert len(re.findall(r"^\d\. ", english, re.M)) == len(re.findall(r"^\d\. ", german, re.M))
        for name in ("fokus", "bekannte_rankings", "bekannte_arbeitgeber"):
            assert (name in english) == (name in german)


def test_ai_is_asked_to_answer_in_english_only_when_chosen(ai):
    profile()
    search()
    assert "English" not in ai["system"]
    digest = client.get("/api/assistant/context").json()["digest"]
    result = client.post("/api/trainings/search", headers=EN, json={"query": "Courses", "context_digest": digest}).json()
    assert "English" in ai["system"]
    assert "Find courses that really take my career further" in ai["system"] + json.dumps(ai["user"], ensure_ascii=False)
    assert "No new courses found." in result["summary"]


def test_copy_template_is_completely_english():
    profile()
    from app.services.prompt_generator_en import LABELS, LINES, VALUES
    source = (ROOT / "backend/app/services/prompt_generator.py").read_text(encoding="utf-8")
    created = client.post("/api/search-prompts/generate", headers=EN, json={"platforms": ["linkedin"], "additional_instructions": "Bitte so lassen"})
    text = created.text
    assert created.status_code in (200, 201), text
    assert "Search strategy" in text and "Bitte so lassen" in text
    assert "Suchstrategie" not in text and "Rahmenbedingungen" not in text
    for german in [*LINES, *(label for label in LABELS)]:
        assert german.removeprefix("# Suchauftrag: ").lstrip("#- ") in source, german
    assert VALUES["Offen"] == "Open"
