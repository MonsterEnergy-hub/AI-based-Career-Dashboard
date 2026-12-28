"""Was eine laufende KI-Anfrage gerade tut, und der Knopf zum Abbrechen. Nur im Arbeitsspeicher."""
from __future__ import annotations

import time
from contextlib import contextmanager
from contextvars import ContextVar
from typing import Callable

MAX_STEPS = 40
_runs: dict[str, "Run"] = {}
current: ContextVar["Run | None"] = ContextVar("careeros_run", default=None)


class Cancelled(RuntimeError):
    def __init__(self) -> None:
        super().__init__("Abgebrochen.")


class Run:
    def __init__(self) -> None:
        self.started = time.monotonic()
        self.steps: list[dict[str, str]] = []
        self.cancelled = False
        self.stop: Callable[[], None] | None = None

    def add(self, kind: str, detail: str = "") -> None:
        step = {"kind": kind, "detail": " ".join(detail.split())[:160]}
        if len(self.steps) < MAX_STEPS and step not in self.steps:
            self.steps.append(step)


@contextmanager
def track(run_id: str | None):
    run = Run()
    if run_id:
        _runs[run_id] = run
    token = current.set(run)
    try:
        yield run
    finally:
        current.reset(token)
        if run_id and _runs.get(run_id) is run:
            del _runs[run_id]


def step(kind: str, detail: str = "") -> None:
    run = current.get()
    if run:
        run.add(kind, detail)


def check() -> None:
    run = current.get()
    if run and run.cancelled:
        raise Cancelled


def snapshot(run_id: str) -> dict:
    run = _runs.get(run_id)
    if run is None:
        return {"running": False, "seconds": 0, "steps": []}
    return {"running": True, "seconds": int(time.monotonic() - run.started), "steps": list(run.steps)}


def cancel(run_id: str) -> bool:
    run = _runs.get(run_id)
    if run is None:
        return False
    run.cancelled = True
    if run.stop:
        run.stop()
    return True
