"""Lesbare Antworten der Ikigai-Kurzform. Frage und Antwort stehen zusammen, damit die KI den Bezug kennt."""
from __future__ import annotations


def short_answers(interview: dict | None) -> list[dict[str, str]]:
    short = interview.get("short") if isinstance(interview, dict) else None
    answers = short.get("answers") if isinstance(short, dict) else None
    rows = []
    for key, row in sorted(answers.items()) if isinstance(answers, dict) else []:
        if not isinstance(row, dict) or not isinstance(row.get("question"), str):
            continue
        choices = row.get("choices") if isinstance(row.get("choices"), list) else []
        parts = [part.strip()[:300] for part in [*choices[:4], row.get("own")] if isinstance(part, str) and part.strip()]
        if parts:
            rows.append({"frage": row["question"][:300], "antwort": "; ".join(parts)})
    return rows[:20]


def any_form_completed(interview: dict | None) -> bool:
    if not isinstance(interview, dict):
        return False
    short = interview.get("short")
    return bool(interview.get("completed") or (isinstance(short, dict) and short.get("completed")))
