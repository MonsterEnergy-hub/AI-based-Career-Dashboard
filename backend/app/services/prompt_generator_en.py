"""Englische Fassung der Kopiervorlage. Übersetzt nur feste Zeilen und Beschriftungen, nie Profildaten."""
from __future__ import annotations

LINES = {
    "# Suchauftrag: Allgemeine Websuche": "# Search instruction: General web search",
    "# Suchauftrag: LinkedIn Jobs": "# Search instruction: LinkedIn Jobs",
    "# Suchauftrag: Indeed": "# Search instruction: Indeed",
    "# Suchauftrag: jobs.ch": "# Search instruction: jobs.ch",
    "# Suchauftrag: JobScout24": "# Search instruction: JobScout24",
    "# Suchauftrag: Unternehmens-Karriereseiten": "# Search instruction: Company careers pages",
    "Nutze präzise Suchoperatoren, Original-Karriereseiten und aktuelle Veröffentlichungsdaten. Trenne echte Stellenanzeigen von allgemeinen Unternehmenshinweisen.": "Use precise search operators, original careers pages and recent publication dates. Separate real job ads from general company information.",
    "Nutze LinkedIn-Jobfilter für Ort, Beschäftigungsart, Erfahrungsniveau und Veröffentlichungsdatum. Ergänze alternative Jobtitel und Synonyme. Verifiziere jede Anzeige auf der Original-Karriereseite.": "Use LinkedIn job filters for location, type of employment, experience level and publication date. Add alternative job titles and synonyms. Verify every ad on the original careers page.",
    "Nutze Indeed-Suchbegriffe und Filter für Ort, Pensum, Arbeitsmodell und Veröffentlichungsdatum. Prüfe die Anzeige beim ausschreibenden Unternehmen.": "Use Indeed search terms and filters for location, working hours, working model and publication date. Check the ad with the company that published it.",
    "Nutze Schweizer Schreibweisen und Begriffe. Berücksichtige Region/Kanton, Pensum in Prozent, Festanstellung und Hybrid-/Remote-Angaben. Prüfe Originalquelle und Aktualität.": "Use Swiss spellings and terms. Consider region/canton, working hours in percent, permanent employment and hybrid/remote details. Check the original source and whether it is current.",
    "Nutze Schweizer Jobtitel, regionale Filter, Pensum und Vertragsart. Prüfe die Original-Karriereseite und vermeide doppelte Vermittleranzeigen.": "Use Swiss job titles, regional filters, working hours and type of contract. Check the original careers page and avoid duplicate agency ads.",
    "Suche direkt auf Unternehmensseiten und ATS-Portalen. Wenn keine offene Stelle existiert, kennzeichne mögliche passende Abteilungen separat als spekulative Initiativbewerbung; erfinde keine Vakanz.": "Search directly on company sites and ATS portals. If there is no opening, list possible suitable departments separately as speculative applications; do not invent a vacancy.",
    "Du unterstützt eine strukturierte, faktenbasierte Stellensuche. Verwende das folgende Profil als Suchgrundlage.": "You support a structured, fact-based job search. Use the following profile as the basis for the search.",
    "Erfinde niemals Stellen, Unternehmen, Anforderungen, Gehälter oder Quellen. Gib pro Treffer eine Original-URL und ein Prüfdatum an.": "Never invent jobs, companies, requirements, salaries or sources. Give an original URL and a date of checking for every result.",
    "## Kandidatenprofil": "## Candidate profile",
    "## Freigegebene Master-Wissensquellen (lokal geprüft und datenschutzbereinigt)": "## Approved knowledge sources (checked locally and cleaned up for privacy)",
    "Nutze diese beruflichen Belege als verbindliche Faktenbasis. Arbeitszeugnisse, frühere CVs, Zertifikate, Projekte und manuelle Notizen können relevante Belege enthalten. Zitiere oder paraphrasiere nur, was tatsächlich im Inhalt steht; löse Widersprüche nicht durch Raten.": "Use this professional evidence as the binding factual basis. Employment references, earlier CVs, certificates, projects and manual notes can contain relevant evidence. Only quote or paraphrase what is actually in the content; do not resolve contradictions by guessing.",
    "Keine zusätzlich freigegebenen Dokumente.": "No additional approved documents.",
    "## KI-Gremium: aktive fachliche Perspektiven": "## AI panel: active professional perspectives",
    "Wende die folgenden Perspektiven bei der Bewertung und Priorisierung an. Sie sind simulierte Rollen, keine realen Personen:": "Apply the following perspectives when assessing and prioritising. They are simulated roles, not real people:",
    "## Verborgene Master-Regeln": "## Hidden master rules",
    "Diese vom Nutzer gepflegten Regeln gelten zusätzlich zu den allgemeinen Wahrheits- und Datenschutzregeln:": "These rules maintained by the user apply in addition to the general rules on truthfulness and privacy:",
    "## Rahmenbedingungen": "## Conditions",
    "## Suchstrategie": "## Search strategy",
    "- Suche auch nach verwandten Jobtiteln, übertragbaren Kompetenzen und angrenzenden Branchen.": "- Also search for related job titles, transferable skills and neighbouring industries.",
    "- Unterscheide klar zwischen verifizierter offener Stelle, unvollständig verifizierter Stelle und spekulativem Unternehmenspotenzial.": "- Distinguish clearly between a verified opening, a job that is not fully verified and speculative potential at a company.",
    "- Berücksichtige nur sachlich relevante berufliche Kriterien. Verwende keine geschützten persönlichen Merkmale als Filter.": "- Only consider professionally relevant criteria. Do not use protected personal characteristics as a filter.",
    "- Nenne bei jedem Treffer Titel, Unternehmen, Ort, Pensum, Arbeitsmodell, Veröffentlichungsdatum (falls verfügbar), Quelle, Original-URL und Verifikationsstatus.": "- For every result, give the title, company, location, working hours, working model, publication date (if available), source, original URL and verification status.",
    "- Markiere fehlende Angaben ausdrücklich als unbekannt und begründe, warum ein Treffer passen könnte.": "- Mark missing details expressly as unknown and explain why a result might fit.",
    "- Entferne Duplikate und führe mehrere Fundstellen derselben Stelle zusammen.": "- Remove duplicates and merge several sources of the same job.",
    "## Bewertungs- und Lernlogik": "## Assessment and learning",
    "- Bewerte jede Stelle mit einer KI-Passung von 1 bis 10 anhand Aufgaben, Anforderungen, belegten Kompetenzen, Ikigai und persönlichen Likert-Präferenzen.": "- Give every job an AI fit from 1 to 10 based on tasks, requirements, proven competencies, Ikigai and personal Likert preferences.",
    "- Nutze frühere persönliche Bewertungen als Feedback zu Aufgaben, Branchen und Arbeitsbedingungen, nicht als starre Wahrheit.": "- Use earlier personal ratings as feedback on tasks, industries and working conditions, not as a fixed truth.",
    "- Gib KI-Passung und persönliche Bewertung getrennt aus. Erfinde keine persönliche Bewertung; ohne Nutzerurteil bleibt sie offen.": "- Show AI fit and personal rating separately. Do not invent a personal rating; without the user's judgement it stays open.",
    "## Gewünschtes Ergebnis": "## Desired result",
    "Erstelle eine priorisierte Liste der passendsten Möglichkeiten mit einer kurzen, belegbaren Begründung und offenen Fragen zur Prüfung.": "Create a prioritised list of the most suitable opportunities with short, verifiable reasons and open questions to check.",
    "## Zusätzliche Anweisungen": "## Additional instructions",
}
LABELS = {
    "- Beruflicher Überblick": "- Professional overview",
    "- Zielrollen und alternative Jobtitel": "- Target roles and alternative job titles",
    "- Kompetenzen": "- Competencies",
    "- Interessen und bevorzugte Aufgaben": "- Interests and preferred tasks",
    "- Berufliche Werte": "- Professional values",
    "- Ikigai-Synthese (kompakter, priorisierter Kontext)": "- Ikigai synthesis (compact, prioritised context)",
    "- Aktuelle Suchgewichtung (1–5)": "- Current search weighting (1–5)",
    "- Persönliche Likert-Bewertungen und Präferenzen": "- Personal Likert ratings and preferences",
    "- Bevorzugte Branchen": "- Preferred industries",
    "- Auszuschliessende Branchen": "- Industries to exclude",
    "- Regionen": "- Regions",
    "- Arbeitsmodell": "- Working model",
    "- Pensum": "- Working hours",
    "- Gehaltsvorstellung": "- Salary expectation",
    "- Suchsprachen": "- Search languages",
    "- Auszuschliessende Begriffe": "- Terms to exclude",
    "- Frühere Bewertungen (KI 1–10 / persönlich 1–5)": "- Earlier ratings (AI 1–10 / personal 1–5)",
}
# Vorgaben, die CareerOS selbst einsetzt, wenn eine Angabe fehlt.
VALUES = {
    "Noch nicht angegeben": "Not given yet", "Aus dem bisherigen Werdegang ableiten und als Vorschlag markieren": "Derive from the career so far and mark as a suggestion",
    "Offen": "Open", "Keine angegeben": "None given", "Noch festzulegen": "Still to be decided", "Flexibel": "Flexible", "Nicht festgelegt": "Not set",
    "Vor Ort": "On site", "Deutsch und Englisch": "German and English", "Deutsch": "German", "Englisch": "English",
    "Französisch und Deutsch": "French and German", "Mehrsprachig / offen": "Multilingual / open",
    "Noch keine bewerteten Stellen vorhanden.": "No rated jobs yet.",
}


def translate_lines(lines: list[str]) -> list[str]:
    result = []
    for line in lines:
        label, separator, value = line.partition(": ")
        if line in LINES:
            line = LINES[line]
        elif separator and label in LABELS:
            line = f"{LABELS[label]}: {VALUES.get(value, value)}"
        result.append(line)
    return result
