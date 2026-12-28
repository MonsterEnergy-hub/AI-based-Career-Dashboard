/** Zeigt die Kurzfassung vollständig und lesbar. Unbekannte Felder erscheinen mit ihrem Rohnamen, nie gar nicht. */
const LABELS: Record<string, string> = {
  beruflicher_ueberblick: "Beruflicher Überblick", stationen: "Stationen", ausbildung: "Ausbildung", kompetenzen: "Kompetenzen", sprachen: "Sprachen",
  praeferenzen: "Rahmenbedingungen", interessen: "Interessen", werte: "Werte", preferred_environment: "Arbeitsumfeld", ikigai: "Ikigai", bewertete_stellen: "Bewertete Stellen",
  target_roles: "Zielrollen", preferred_industries: "Bevorzugte Branchen", excluded_industries: "Ausgeschlossene Branchen", exclude_terms: "Ausgeschlossene Begriffe",
  location: "Region", locations: "Regionen", work_model: "Arbeitsmodell", employment_percent: "Pensum", search_language: "Suchsprache", search_weights: "Gewichtung von 1 bis 5",
  skills: "Kompetenzen", culture: "Kultur", salary: "Lohn", industry: "Branche", growth: "Entwicklung",
  executive_summary: "Zusammenfassung", four_perspectives: "Vier Perspektiven", recurring_patterns: "Muster", career_directions: "Berufliche Richtungen",
  work_environment: "Arbeitsumfeld", non_negotiables: "Unverzichtbar", next_steps: "Nächste Schritte", confidence: "Sicherheit der Auswertung",
  love: "Was du liebst", good_at: "Worin du gut bist", world_needs: "Was die Welt braucht", paid_for: "Wofür du bezahlt wirst",
  enjoy: "Was du gerne tust", strengths: "Stärken", kurzform: "Antworten aus der Kurzform", interview_answer_sample: "Antworten aus der Langform", note: "Hinweis",
  frage: "Frage", antwort: "Antwort", pattern: "Muster", evidence: "Beleg", interpretation: "Deutung", title: "Titel", rationale: "Begründung",
  role_examples: "Beispielrollen", industries: "Branchen", fit_signals: "Was passt", gaps_and_uncertainties: "Lücken und Unsicherheiten", "30_day_experiment": "Versuch für 30 Tage",
  titel: "Titel", firma: "Firma", ki_1_10: "KI von 10", persoenlich_1_5: "Deine Note von 5",
};
const FROM_CV = ["beruflicher_ueberblick", "stationen", "ausbildung", "kompetenzen"];
const label = (key: string) => LABELS[key] ?? key.replace(/^q0*(\d+)$/, "Frage $1").replaceAll("_", " ");
const empty = (value: unknown): boolean => value === null || value === undefined || value === "" || (typeof value === "object" && Object.values(value).every(empty));

function Value({ value }: { value: unknown }) {
  if (Array.isArray(value)) return <ul>{value.filter((item) => !empty(item)).map((item, index) => <li key={index}><Value value={item}/></li>)}</ul>;
  if (value && typeof value === "object") return <dl>{Object.entries(value).filter(([, item]) => !empty(item)).map(([key, item]) => <div key={key}><dt>{label(key)}</dt><dd><Value value={item}/></dd></div>)}</dl>;
  return <span translate="no">{String(value)}</span>;
}

export default function ProfilePreview({ context, withoutCv }: { context: unknown; withoutCv: boolean }) {
  return <div className="profile-preview" tabIndex={0} role="region" aria-label="Kurzfassung deines Profils">
    {Object.entries(context as Record<string, unknown>).filter(([, value]) => !empty(value)).map(([key, value]) => <section key={key}>
      <h3><span>{label(key)}</span>{withoutCv && FROM_CV.includes(key) && <small>bleibt hier</small>}</h3><Value value={value}/>
    </section>)}
  </div>;
}
