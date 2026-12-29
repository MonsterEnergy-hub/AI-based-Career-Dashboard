"""Der Claude-Skill stellt dieselben Fragen und nutzt dieselben Master-Prompts wie das Programm."""
import json
import re
import subprocess
import sys
import zipfile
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
    pages = {page.name for page in SKILL.glob("*.md")}
    with zipfile.ZipFile(tmp_path / "careeros.skill") as skill, zipfile.ZipFile(tmp_path / "careeros.plugin") as plugin:
        assert set(skill.namelist()) == {f"careeros/{name}" for name in pages}
        assert set(plugin.namelist()) == {".claude-plugin/plugin.json"} | {f"skills/careeros/{name}" for name in pages}
        head = skill.read("careeros/SKILL.md").decode("utf-8").split("---")[1]
        assert re.findall(r"^([\w-]+):", head, re.M) == ["name", "description"]
