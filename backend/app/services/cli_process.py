"""Claude Code und Codex starten, mitlesen und zuverlässig beenden.

subprocess.run beendet unter Windows nur das Startskript (claude.cmd). Der eigentliche Prozess hält die
Ausgabe offen, und die Anfrage hängt über das Zeitlimit hinaus. Hier endet immer der ganze Prozessbaum.
"""
from __future__ import annotations

import os
import signal
import subprocess
import threading
from contextvars import copy_context
from typing import Callable

from app.services import progress


def _kill_tree(process: subprocess.Popen) -> None:
    if os.name == "nt":
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(process.pid)], capture_output=True, check=False)
    else:
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            pass
    if process.poll() is None:
        process.kill()


def run(arguments: list[str], *, input: str, timeout: float, cwd: str, env: dict[str, str],
        on_line: Callable[[str], None] | None = None) -> subprocess.CompletedProcess:
    progress.check()
    process = subprocess.Popen(
        arguments, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
        encoding="utf-8", errors="replace", cwd=cwd, env=env, start_new_session=os.name != "nt",
    )
    output: list[str] = []
    errors: list[str] = []

    def write() -> None:
        try:
            process.stdin.write(input)
            process.stdin.close()
        except (OSError, ValueError):
            pass  # Der Prozess hat sich schon beendet.

    context = copy_context()  # Ein neuer Thread kennt die laufende Anfrage sonst nicht.

    def read() -> None:
        for line in process.stdout:
            output.append(line)
            if on_line:
                try:
                    context.run(on_line, line)
                except Exception:  # Die Fortschrittsanzeige darf eine Antwort nie verhindern.
                    pass

    threads = [threading.Thread(target=target, daemon=True) for target in (write, read, lambda: errors.append(process.stderr.read()))]
    for thread in threads:
        thread.start()
    current = progress.current.get()
    if current:
        current.stop = lambda: _kill_tree(process)
        if current.cancelled:
            _kill_tree(process)
    try:
        process.wait(timeout)
    except subprocess.TimeoutExpired:
        _kill_tree(process)
        raise
    finally:
        if current:
            current.stop = None
        for thread in threads:
            thread.join(5)
    progress.check()
    return subprocess.CompletedProcess(arguments, process.returncode, "".join(output), "".join(errors))
