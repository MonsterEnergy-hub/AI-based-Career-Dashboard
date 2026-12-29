"""Packt den Claude-Skill als zwei Dateien zum Hochladen: careeros.skill und careeros.plugin.

Aufruf aus dem Repository: python scripts/build_skill.py [Zielordner]
"""
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).parents[1]
PLUGIN = ROOT / "skill"
SKILL = PLUGIN / "skills/careeros"


def files() -> list[Path]:
    return sorted(path for path in SKILL.iterdir() if path.suffix in (".md", ".py", ".png"))


def build(target: Path) -> list[Path]:
    target.mkdir(parents=True, exist_ok=True)
    skill, plugin = target / "careeros.skill", target / "careeros.plugin"
    with zipfile.ZipFile(skill, "w", zipfile.ZIP_DEFLATED) as archive:
        for page in files():
            text = page.read_bytes()
            if page.name == "SKILL.md":
                # Kennt nur Claude Code; beim Hochladen eines einzelnen Skills sind andere Angaben nicht erlaubt.
                text = re.sub(rb"^argument-hint:.*\n", b"", text, count=1, flags=re.M)
            archive.writestr(f"careeros/{page.name}", text)
    with zipfile.ZipFile(plugin, "w", zipfile.ZIP_DEFLATED) as archive:
        for path in [PLUGIN / ".claude-plugin/plugin.json", *files()]:
            archive.write(path, path.relative_to(PLUGIN).as_posix())
    return [skill, plugin]


if __name__ == "__main__":
    for file in build(Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "dist"):
        print(file)
