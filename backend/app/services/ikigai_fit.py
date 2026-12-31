"""Die vier Ikigai-Kreise je Stelle: Was die KI dazu sagt, wird geprüft und begrenzt den Score."""
from __future__ import annotations

CIRCLES = ("begeistert", "koennen", "welt", "bezahlt")
ANSWERS = ("ja", "teils", "nein", "unklar")
# Fehlt ein Kreis klar, ist es kein Ikigai-Treffer, egal wie gut der Rest klingt.
CAP = 6
# Steht in beiden Prompts gleich, damit erste und zweite Einschätzung dasselbe messen.
RULE = (
    "kreise (Objekt mit begeistert, koennen, welt, bezahlt; je ja, teils, nein oder unklar: Machen die Aufgaben Freude, passen Stärken und Voraussetzungen, "
    "stiftet die Wirkung Sinn, stimmen Lohn und Bedingungen? nein nur bei klarem Widerspruch, unklar, wenn das Inserat nichts dazu sagt; "
    "verlangt das Inserat zwingend etwas, das laut Angaben klar fehlt, ist koennen nein, ist es bald erfüllt wie ein laufender Abschluss, teils; "
    f"mit einem nein höchstens score {CAP}; ohne Ikigai in den Angaben weglassen)"
)


def circles(row: dict) -> dict[str, str]:
    found = row.get("kreise")
    if not isinstance(found, dict):
        return {}
    return {name: found[name] for name in CIRCLES if found.get(name) in ANSWERS}


def capped(score: int, found: dict[str, str]) -> int:
    return min(score, CAP) if "nein" in found.values() else score

# Gilt für die Suche und die Beurteilung der gelesenen Inserate.
COMMUTE_RULE = (
    "Steht arbeitsweg in den praeferenzen, zählt die Zeit von Tür zu Tür ab dem dort genannten Wohnort, sonst ab location, für ÖV und Auto getrennt: Mit ÖV zählen Bahnlinien, Umsteigen und der Weg ab Haltestelle, "
    "mit dem Auto Stosszeiten. Nenne in reason die geschätzte Zeit je genanntem Verkehrsmittel als «geschätzt», ist sie unklar, sag es. Klar zu weit ohne passendes Homeoffice: höchstens score 4. "
)
