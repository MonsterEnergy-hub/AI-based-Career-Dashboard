"""Baut CareerOS als Ordner mit eigenem Python und fertiger Oberfläche.

Aufruf aus dem Repository, nach `npm ci` und der Installation der Python-Pakete:
    python scripts/build_desktop.py
"""
import os
import re
import shutil
import subprocess
import sys
import sysconfig
import tempfile
from importlib import metadata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
TARGET = DIST / "CareerOS"
LICENSE_NAME = re.compile(r"^(licen[cs]e|copying|notice)", re.IGNORECASE)
BUILD_ONLY = {"pip", "pytest", "pip-audit", "pyinstaller-hooks-contrib", "altgraph", "pefile"}


def run(*command: str, cwd: Path = ROOT, **env: str) -> None:
    subprocess.run(command, cwd=cwd, env={**os.environ, **env}, check=True)


def build_web() -> None:
    npm = shutil.which("npm")
    if not npm:
        raise SystemExit("npm fehlt.")
    run(npm, "run", "build", cwd=ROOT / "web", CAREEROS_EXPORT="1", NEXT_PUBLIC_API_URL="/api", NEXT_TELEMETRY_DISABLED="1")


def build_program() -> None:
    with tempfile.TemporaryDirectory() as work:
        entry = Path(work) / "CareerOS.py"
        entry.write_text("from app.desktop import run\nrun()\n", encoding="utf-8")
        run(
            sys.executable, "-m", "PyInstaller", "--noconfirm", "--clean", "--onedir", "--console", "--noupx",
            "--name", "CareerOS", "--paths", str(ROOT / "backend"), "--collect-submodules", "app",
            "--collect-submodules", "keyring.backends", "--copy-metadata", "keyring",
            "--add-data", f"{ROOT / 'web' / 'out'}{os.pathsep}web/out",
            "--distpath", str(DIST), "--workpath", str(Path(work) / "build"), "--specpath", work, str(entry),
        )


def collect_licenses() -> None:
    """Die mitgelieferten Pakete verlangen, dass ihre Lizenztexte dabei sind."""
    parts: dict[str, str] = {}
    for candidate in (Path(sys.base_prefix) / "LICENSE.txt", Path(sysconfig.get_path("stdlib")) / "LICENSE.txt"):
        if candidate.is_file():
            parts["Python"] = candidate.read_text(encoding="utf-8", errors="replace")
            break
    for package in metadata.distributions():
        name = package.metadata["Name"]
        if name.lower() in BUILD_ONLY:
            continue
        texts = [Path(package.locate_file(item)).read_text(encoding="utf-8", errors="replace")
                 for item in package.files or [] if LICENSE_NAME.match(item.name) and Path(package.locate_file(item)).is_file()]
        declared = package.metadata.get("License-Expression") or package.metadata.get("License") or ""
        parts[f"{name} {package.version}"] = "\n\n".join(texts) or f"Lizenz laut Paket: {declared[:200] or 'siehe Projektseite'}"
    listing = subprocess.run([shutil.which("npm") or "npm", "ls", "--omit=dev", "--all", "--parseable"],
                             cwd=ROOT / "web", capture_output=True, text=True, encoding="utf-8").stdout
    for line in listing.splitlines()[1:]:
        folder = Path(line)
        for item in sorted(folder.glob("*")) if folder.is_dir() else []:
            if item.is_file() and LICENSE_NAME.match(item.name):
                parts[f"npm: {line.replace(os.sep, '/').rsplit('node_modules/', 1)[-1]}"] = item.read_text(encoding="utf-8", errors="replace")
                break
    text = "\n\n".join(f"{'=' * 70}\n{name}\n{'=' * 70}\n{body.strip()}" for name, body in sorted(parts.items()))
    (TARGET / "LIZENZEN.txt").write_text(text + "\n", encoding="utf-8")
    print(f"{len(parts)} Lizenzen gesammelt.")


if __name__ == "__main__":
    build_web()
    build_program()
    collect_licenses()
    print(f"Fertig: {TARGET}")
