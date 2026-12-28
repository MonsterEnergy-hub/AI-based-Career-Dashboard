"""Bearbeitbare Master-Prompts, die CareerOS bei Stellensuche, Weiterbildungen und Lebenslauf tatsächlich verwendet.

Ausgabeformat, Belegpflicht und Datenschutz stehen fest im Code und lassen sich hier nicht abschalten.
"""
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.search_prompt import SearchPrompt
from app.services.language import is_english

MAX_PROMPT_CHARS = 6_000

DEFAULT_PROMPTS = {
    "search": """Finde aktuell offene Stellen, die wirklich zu mir passen.

1. Zeig mir kein Inserat nochmals, das ich schon bekommen habe, auch nicht von einem anderen Portal. Andere Stellen derselben Firma und gleiche Titel anderswo sind neu.
2. Bearbeite pro Suche nur den Schwerpunkt, den fokus nennt. Die anderen kommen in den nächsten Suchen dran.
   - Rankings und neue Arbeitgeber: Suche zu meiner Branche oder meinem Interesse offizielle, öffentliche Rankings oder Verzeichnisse (Behörden, Verbände, anerkannte Arbeitgeberrankings), die noch nicht unter bekannte_rankings stehen. Prüfe die eigenen Karriereseiten der passenden Firmen daraus. Nenne im Hinweis das Ranking mit Jahr. Findest du keines, sag es und erfinde keines.
   - Karriereseiten und Bewerbersysteme: Prüfe zuerst passende Firmen aus bekannte_arbeitgeber. Suche danach auf Workday (myworkdayjobs.com), SuccessFactors, SmartRecruiters, Greenhouse, Lever, Ashby, Personio, Recruitee, Teamtailor und Workable.
   - Jobplattformen: Suche auf LinkedIn, Indeed, jobs.ch und JobScout24.
3. Leite die Suchbegriffe aus meinem Ikigai ab, also aus Aufgaben, Stärken und Wirkung, nicht nur aus Titeln. Nutze auch verwandte Jobtitel, Synonyme, englische Varianten und angrenzende Branchen.
4. Bevorzuge das Originalinserat beim Arbeitgeber.
5. Gewichte Ikigai, Kompetenzen, Region und Pensum. Meine Bewertungen von 1 bis 5 zeigen, was mir gefällt; eine tiefe Note schliesst weder die Firma noch den Jobtitel aus.
6. Bewerte streng: 9 bis 10 nur bei klarer Übereinstimmung, 1 bis 3, wenn Wesentliches fehlt.""",
    "training": """Finde Weiterbildungen, die mich beruflich wirklich weiterbringen.

1. Vergleiche meine Zielstellen mit meinen Kompetenzen. Welche ein bis drei Anforderungen kommen mehrmals vor und sind in meinem Profil nicht belegt? Suche zuerst dafür. Ohne Zielstellen gehst du von meinen Ikigai-Richtungen aus.
2. Suche beim Anbieter selbst und in offiziellen Verzeichnissen, in der Schweiz zum Beispiel berufsberatung.ch.
3. Bring eine Mischung: kurze Kurse, Zertifikate und anerkannte Abschlüsse, darunter mindestens eine günstige oder kostenlose Möglichkeit.
4. Achte auf meine Region und darauf, was neben der Arbeit machbar ist. Online ist willkommen.
5. Lass das Gremium prüfen: Verlangen Arbeitgeber das? Passt es zu meinem Ikigai? Ist der Aufwand realistisch? Ist der Abschluss anerkannt?
6. Bewerte streng: 9 bis 10 nur, wenn eine Weiterbildung eine wichtige Lücke schliesst und zu mir passt. Reicht ein kurzer Kurs, empfiehl keinen teuren Lehrgang.""",
    "cv": """Passe meinen Lebenslauf an genau diese Stelle an.

1. Lies das Inserat als Teamlead des Fachgebiets: Welche 5 Anforderungen entscheiden?
2. Ordne jede Station danach, wie gut sie diese Anforderungen belegt. Die relevantesten Stationen kommen nach vorne.
3. Baue relevante Stationen aus, mit Aufgaben, Wirkung und Belegen aus Arbeitszeugnissen und Lebenslauf. Kürze weniger relevante auf das Wesentliche. Lass keine Station weg und ändere keine Zeiträume.
4. Lass das Gremium nacheinander prüfen:
   - Senior Recruiter: In 10 Sekunden verständlich? Wichtige Begriffe aus dem Inserat enthalten?
   - Teamlead des Zielthemas: Überzeugen Beispiele und Tiefe fachlich?
   - Kommunikations- und Medienpsychologie: Klar, aktiv, leicht zu überfliegen?
   - Persönlichkeitspsychologie: Klingt es nach mir und passt es zu meinem Ikigai, ohne Etiketten?
   - Arbeits- und Organisationspsychologie: Passen Arbeitsweise und Umfeld zur Stelle?
   - Nach Dale Carnegie: Steht der Nutzen für den Arbeitgeber im Vordergrund, ohne Schmeichelei?
   - Nach Leil Lowndes: Macht der Einstieg neugierig und bietet er Anknüpfungspunkte fürs Gespräch?
5. Widersprechen sich die Rollen, gilt: Wahrheit vor Wirkung, Relevanz vor Vollständigkeit.
6. Fasse in der Einschätzung zusammen, was das Gremium geändert hat und welche Belege noch fehlen.""",
}


ENGLISH_PROMPTS = {
    "search": """Find current job openings that really suit me.

1. Do not show me any ad I have already received, not even from a different portal. Other jobs at the same company and the same title elsewhere are new.
2. In each search, only work on the focus named in fokus. The others follow in the next searches.
   - Rankings and new employers: For my industry or interests, look for official, public rankings or directories (authorities, associations, recognised employer rankings) that are not yet listed under bekannte_rankings. Check the careers pages of the suitable companies in them. Name the ranking and its year in the note. If you find none, say so and do not invent one.
   - Careers pages and applicant systems: First check suitable companies from bekannte_arbeitgeber. Then search Workday (myworkdayjobs.com), SuccessFactors, SmartRecruiters, Greenhouse, Lever, Ashby, Personio, Recruitee, Teamtailor and Workable.
   - Job platforms: Search LinkedIn, Indeed, jobs.ch and JobScout24.
3. Derive the search terms from my Ikigai, that is from tasks, strengths and impact, not only from titles. Also use related job titles, synonyms, German and English variants and neighbouring industries.
4. Prefer the original ad on the employer's site.
5. Weigh Ikigai, competencies, region and working hours. My ratings from 1 to 5 show what I like; a low rating rules out neither the company nor the job title.
6. Score strictly: 9 to 10 only for a clear match, 1 to 3 if something essential is missing.""",
    "training": """Find courses that really take my career further.

1. Compare my target jobs with my competencies. Which one to three requirements appear several times and are not shown in my profile? Search for those first. Without target jobs, start from my Ikigai directions.
2. Search the provider's own site and official directories, in Switzerland for example berufsberatung.ch.
3. Bring a mix: short courses, certificates and recognised qualifications, including at least one low-cost or free option.
4. Consider my region and what is manageable alongside work. Online is welcome.
5. Have the panel check: Do employers ask for this? Does it match my Ikigai? Is the effort realistic? Is the qualification recognised?
6. Score strictly: 9 to 10 only if a course closes an important gap and suits me. If a short course is enough, do not recommend an expensive programme.""",
    "cv": """Tailor my CV to exactly this job.

1. Read the ad as a team lead in the field: which 5 requirements are decisive?
2. Order every position by how well it proves these requirements. The most relevant positions move to the front.
3. Expand relevant positions with tasks, impact and evidence from employment references and the CV. Shorten less relevant ones to the essentials. Do not leave out any position and do not change any periods.
4. Have the panel check one after the other:
   - Senior recruiter: Clear within 10 seconds? Are important terms from the ad included?
   - Team lead in the target field: Are the examples and depth professionally convincing?
   - Communication and media psychology: Clear, active, easy to skim?
   - Personality psychology: Does it sound like me and match my Ikigai, without labels?
   - Work and organisational psychology: Do working style and environment suit the job?
   - After Dale Carnegie: Does the benefit for the employer come first, without flattery?
   - After Leil Lowndes: Does the opening spark curiosity and offer starting points for a conversation?
5. If the roles disagree: truth before effect, relevance before completeness.
6. In the assessment, sum up what the panel changed and which evidence is still missing.""",
}


def templates() -> dict[str, str]:
    """Vorlagen in der Sprache der Oberfläche. Feldnamen wie fokus bleiben, weil die KI sie so erhält."""
    return ENGLISH_PROMPTS if is_english() else DEFAULT_PROMPTS


def chat_rules(prompt: str) -> str:
    """Suchregeln für den Chat: ohne den Punkt zum Wechsel der Schwerpunkte, der nur für die Stellensuche gilt."""
    kept, skipping = [], False
    for line in prompt.splitlines():
        if not line.startswith((" ", "\t")):
            skipping = "fokus" in line
        if not skipping:
            kept.append(line)
    return "\n".join(kept).strip()


def active_prompt(db: Session, kind: str) -> str:
    """Zuletzt gespeicherte Fassung des Nutzers, sonst die Vorlage."""
    saved = db.scalar(select(SearchPrompt).where(SearchPrompt.platform == kind)
                      .order_by(SearchPrompt.version.desc(), SearchPrompt.created_at.desc()).limit(1))
    return (saved.prompt_text if saved else templates()[kind])[:MAX_PROMPT_CHARS]
