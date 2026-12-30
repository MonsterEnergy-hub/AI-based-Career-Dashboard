"""Der Claude-Skill stellt dieselben Fragen und nutzt dieselben Master-Prompts wie das Programm."""
import json
import re
import subprocess
import sys
import zipfile
from xml.etree import ElementTree
from pathlib import Path

from app.services.master_prompts import DEFAULT_PROMPTS

ROOT = Path(__file__).parents[2]
SKILL = ROOT / "skill/skills/careeros"


def read(path) -> str:
    return path.read_text(encoding="utf-8")


def test_questions_match_the_program():
    for source, target, count in (("ikigai-short.ts", "fragen-kurz.md", 12), ("ikigai-questions.ts", "fragen-lang.md", 50)):
        code, text = read(ROOT / "web/lib" / source), read(SKILL / target)
        prompts = re.findall(r'prompt: "([^"]+)"', code)
        assert len(prompts) == count and all(f"{number}. {prompt}" in text for number, prompt in enumerate(prompts, 1))
        for options in re.findall(r"options: (\[[^\]]+\])", code):
            assert all(option in text for option in json.loads(options))


def test_master_prompts_match_the_program():
    assert DEFAULT_PROMPTS["training"] in read(SKILL / "weiterbildung.md") and DEFAULT_PROMPTS["cv"] in read(SKILL / "lebenslauf.md")
    rules = [line for line in DEFAULT_PROMPTS["search"].splitlines() if line[:2] in ("1.", "3.", "4.", "5.", "6.")]
    assert len(rules) == 5 and all(rule in read(SKILL / "suche.md") for rule in rules)


def test_plugin_is_complete():
    plugin = json.loads(read(ROOT / ".claude-plugin/marketplace.json"))["plugins"][0]
    assert json.loads(read(ROOT / plugin["source"] / ".claude-plugin/plugin.json"))["name"] == plugin["name"]
    for page in SKILL.glob("*.md"):
        assert all((SKILL / link).is_file() for link in re.findall(r"\]\(([\w-]+\.md)\)", read(page)))


def test_downloads_contain_the_whole_skill(tmp_path):
    subprocess.run([sys.executable, str(ROOT / "scripts/build_skill.py"), str(tmp_path)], check=True)
    pages = {page.name for page in SKILL.iterdir() if page.is_file()}
    assert {"karten.py", "word.py", "ikigai.png"} <= pages
    assert (tmp_path / "careeros-chatgpt.zip").read_bytes() == (tmp_path / "careeros.skill").read_bytes()
    with zipfile.ZipFile(tmp_path / "careeros.skill") as skill, zipfile.ZipFile(tmp_path / "careeros.plugin") as plugin:
        assert set(skill.namelist()) == {f"careeros/{name}" for name in pages}
        assert set(plugin.namelist()) == {".claude-plugin/plugin.json"} | {f"skills/careeros/{name}" for name in pages}
        head = skill.read("careeros/SKILL.md").decode("utf-8").split("---")[1]
        assert re.findall(r"^([\w-]+):", head, re.M) == ["name", "description"]


def run(script, *args):
    subprocess.run([sys.executable, "-B", str(SKILL / script), *map(str, args)], check=True)


def test_cards_offer_a_rating_and_escape_foreign_text(tmp_path):
    example = json.loads(re.search(r"```json\n(.+?)\n```", read(SKILL / "karten.md"), re.S)[1])
    example["treffer"][0].update(titel="<script>alert(1)</script>", link="https://example.com/a?b=1&c=2")
    example["treffer"].append({"note": 5, "titel": "Beispielstelle", "link": "javascript:alert(1)", "fakten": [["Dauer", "6 Monate"]]})
    (tmp_path / "treffer.json").write_text(json.dumps(example), encoding="utf-8")
    run("karten.py", tmp_path / "treffer.json", tmp_path / "Stellen.html")
    page = read(tmp_path / "Stellen.html")
    assert "<script>alert" not in page and "javascript:" not in page and "https://example.com/a?b=1&amp;c=2" in page
    assert page.count('type="radio"') == 10 and "Deine Bewertung" in page and "6 Monate" in page and "✓ Begeistert: ja" in page


def test_search_asks_for_ratings_and_offers_to_widen():
    text = read(SKILL / "suche.md")
    assert "**Bewerte die Stellen**" in text and "weite die Suche aus" in text
    assert "Wunschfirmen: Such jede einzeln" in text and "**Noch nicht durchsucht:**" in text


def test_word_document_is_valid(tmp_path):
    points = "\n".join(f"- **Punkt {number}:** Text & <Zeichen>" for number in range(4))
    (tmp_path / "kompass.md").write_text(
        f"---\nname: x\n---\n# Mein Karriere-Kompass\nStand: heute\n## Ikigai\nSatz.\n{points}\n## Richtungen\n| A | B |\n|---|---|\n| 1 | **2** |\n"
        "## Suchregeln\n1. Regel\n## Weitere Aufgaben\nlies weiterbildung.md\n", encoding="utf-8")
    run("word.py", tmp_path / "kompass.md", tmp_path / "k.docx")
    with zipfile.ZipFile(tmp_path / "k.docx") as word:
        parts = {name: word.read(name) for name in word.namelist()}
    for name, data in parts.items():
        if not name.endswith(".png"):
            ElementTree.fromstring(data)
    text = "".join(ElementTree.fromstring(parts["word/document.xml"]).itertext())
    assert "word/media/ikigai.png" in parts and "Text & <Zeichen>" in text and "Regel" in text and "Lebenslauf anpassen" in text and "Stellen suchen" in text and "Gegenprobe" in text
    assert "**" not in text and "name: x" not in text and "lies weiterbildung.md" not in text and "karten.md" not in text
