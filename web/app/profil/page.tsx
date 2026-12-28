"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, LoaderCircle, Save } from "lucide-react";
import { apiRequest } from "../../lib/api";

type Entry = string | Record<string, unknown>;
type Assessment = { dimension?: string; value?: number };
type Profile = {
  full_name?: string | null; professional_summary?: string | null; work_history?: Entry[]; education?: Entry[]; skills?: Entry[]; languages?: Entry[];
  interests?: string[]; values?: string[]; preferences?: Record<string, unknown>; likert_assessments?: Assessment[];
  ikigai?: { preferred_environment?: string; interview?: { demographics?: Record<string, string> } } & Record<string, unknown>;
};

const EMPTY = {
  full_name: "", professional_summary: "", work_history: "", education: "", skills: "", languages: "", interests: "", values: "", location: "",
  work_model: "Offen", employment_percent: "Flexibel", target_roles: "", preferred_industries: "", exclude_terms: "", salary_expectation: "",
  search_language: "Deutsch und Englisch", preferred_environment: "",
};
type Form = typeof EMPTY;
const PRIORITIES = [
  { key: "autonomy", label: "Selbstständigkeit und Gestaltungsspielraum" }, { key: "collaboration", label: "Zusammenarbeit im Team" },
  { key: "learning", label: "Lernen und Entwicklung" }, { key: "stability", label: "Planbarkeit und Stabilität" }, { key: "impact", label: "Sichtbarer Beitrag und Wirkung" },
];

/** Eine Zeile pro Eintrag, gleich zusammengesetzt wie im Programmkern (profile_import.text_of). */
const show = (entry: Entry) => {
  if (typeof entry === "string") return entry.replace(/\s+/g, " ").trim();
  const name = [entry.title ?? entry.qualification ?? entry.name, entry.employer ?? entry.institution].filter(Boolean).join(", ");
  return String(entry.description || (entry.period ? `${name} (${entry.period})` : name)).replace(/\s+/g, " ").trim();
};
const lines = (entries: Entry[] = []) => entries.map(show).filter(Boolean).join("\n");
const commas = (entries: Entry[] = []) => entries.map(show).filter(Boolean).join(", ");
const split = (text: string, by: RegExp = /[,;\n]/) => text.split(by).map((item) => item.trim()).filter(Boolean);
/** Unveränderte Einträge behalten ihre Einzelheiten, etwa Firma und Zeitraum aus dem Lebenslauf. */
const merge = (parts: string[], before: Entry[] = []): Entry[] => parts.map((part) => before.find((entry) => show(entry) === part) ?? part);
const stations = (text: string, before?: Entry[]) => merge(split(text, /\n/), before).map((entry) => typeof entry === "string" ? { description: entry } : entry);
const names = (text: string, before: Entry[] = []) => text === commas(before) ? before : merge(split(text), before);

export default function ProfilePage() {
  const [form, setForm] = useState<Form>(EMPTY);
  const [profile, setProfile] = useState<Profile>({});
  const [priorities, setPriorities] = useState<Record<string, number>>({});
  const [status, setStatus] = useState<"loading" | "failed" | "ready" | "saving" | "saved" | "error">("loading");
  const [message, setMessage] = useState("");

  useEffect(() => {
    apiRequest<Profile | null>("/profile").then((data) => {
      const saved = data ?? {};
      const preferences = saved.preferences ?? {};
      const asked = saved.ikigai?.interview?.demographics ?? {};
      const own = {
        work_history: lines(saved.work_history), education: lines(saved.education), languages: commas(saved.languages), location: String(preferences.location ?? ""),
      };
      // Was schon im Fragebogen steht, nicht nochmals tippen lassen.
      const filled = {
        work_history: own.work_history || (asked.experience_context ?? ""), education: own.education || (asked.education_context ?? ""),
        languages: own.languages || (asked.languages_context ?? ""), location: own.location || (asked.region ?? ""),
      };
      const text = (key: keyof Form) => typeof preferences[key] === "string" && preferences[key] ? { [key]: preferences[key] } : {};
      const list = (key: string) => Array.isArray(preferences[key]) ? commas(preferences[key] as Entry[]) : "";
      setProfile(saved);
      setForm({
        ...EMPTY, ...text("work_model"), ...text("employment_percent"), ...text("salary_expectation"), ...text("search_language"), ...filled,
        full_name: saved.full_name ?? "", professional_summary: saved.professional_summary ?? "",
        skills: commas(saved.skills), interests: commas(saved.interests), values: commas(saved.values),
        target_roles: list("target_roles"), preferred_industries: list("preferred_industries"), exclude_terms: list("exclude_terms"),
        preferred_environment: String(preferences.preferred_environment ?? saved.ikigai?.preferred_environment ?? ""),
      });
      setPriorities(Object.fromEntries((saved.likert_assessments ?? []).flatMap((item) => item.dimension && item.value ? [[item.dimension, item.value]] : [])));
      if (JSON.stringify(own) !== JSON.stringify(filled)) setMessage("Einige Felder sind aus deinem Ikigai-Fragebogen vorausgefüllt. Speichere, damit sie gelten.");
      setStatus("ready");
    }).catch((error: unknown) => {
      setStatus("failed");
      setMessage(error instanceof Error ? error.message : "Profil konnte nicht geladen werden.");
    });
  }, []);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("saving"); setMessage("");
    const known = PRIORITIES.map((item) => item.key);
    // Das Ikigai gehört dem Fragebogen und geht hier nicht mit.
    const payload = {
      full_name: form.full_name.trim() || null,
      professional_summary: form.professional_summary.trim() || null,
      work_history: stations(form.work_history, profile.work_history),
      education: stations(form.education, profile.education),
      skills: names(form.skills, profile.skills), languages: names(form.languages, profile.languages),
      interests: names(form.interests, profile.interests), values: names(form.values, profile.values),
      preferences: {
        ...(profile.preferences ?? {}),
        location: form.location.trim(), work_model: form.work_model, employment_percent: form.employment_percent,
        target_roles: split(form.target_roles), preferred_industries: split(form.preferred_industries), exclude_terms: split(form.exclude_terms),
        salary_expectation: form.salary_expectation.trim(), search_language: form.search_language, preferred_environment: form.preferred_environment.trim(),
      },
      likert_assessments: [
        ...(profile.likert_assessments ?? []).filter((item) => !known.includes(item.dimension ?? "")),
        ...known.filter((key) => priorities[key]).map((dimension) => ({ dimension, value: priorities[dimension], interpretation: "Persönliche Präferenz, keine psychologische Diagnose." })),
      ],
      change_note: "Karriereprofil über die Benutzeroberfläche aktualisiert",
    };
    try {
      setProfile(await apiRequest<Profile>("/profile", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      }, { errorMessage: "Speichern fehlgeschlagen." }));
      setStatus("saved");
      setMessage("Gespeichert. Prüfe im KI-Chat die Kurzfassung, damit die Suche die neuen Angaben nutzt.");
    } catch (error) {
      setStatus("error");
      setMessage(error instanceof Error ? error.message : "Speichern nicht möglich.");
    }
  }

  const field = (key: keyof Form) => ({ value: form[key], onChange: (event: { target: { value: string } }) => { setForm((current) => ({ ...current, [key]: event.target.value })); setStatus((current) => current === "saved" ? "ready" : current); } });
  const comma = <span className="field-hint">Mit Komma trennen</span>;
  const wrong = status === "error" || status === "failed";

  return (
    <main className="profile-page">
      <Link href="/" className="back-link"><ArrowLeft size={16}/> Zurück zum Dashboard</Link>
      <div className="profile-intro"><h1>Dein Karriereprofil</h1><p>Alles über dich an einem Ort. Jedes Feld ist freiwillig. Was dich antreibt, steht in deinem <Link href="/ikigai-interview">Ikigai-Fragebogen</Link>.</p></div>
      <form className="profile-form" onSubmit={saveProfile}>
        <section className="form-section"><h2>Was du mitbringst</h2>
          <p className="provider-storage">Lieber nicht abtippen? <Link href="/einstellungen/wissen">Aus Lebenslauf, Zeugnis oder Website übernehmen</Link></p>
          <label>Dein Name<input {...field("full_name")} placeholder="Vor- und Nachname"/></label>
          <label>Beruflicher Überblick<textarea rows={4} {...field("professional_summary")} placeholder="Erzähle kurz von deiner Erfahrung, deinen bisherigen Rollen und dem, was dich auszeichnet."/></label>
          <label>Berufserfahrung <span className="field-hint">Eine Station pro Zeile · Rolle, Arbeitgeber und Zeitraum</span><textarea rows={5} {...field("work_history")} placeholder={"z. B. Projektleitung, Beispiel AG, 2021–2024\nKundenberatung, Muster GmbH, 2018–2021"}/></label>
          <label>Ausbildung und Weiterbildungen <span className="field-hint">Eine Angabe pro Zeile</span><textarea rows={4} {...field("education")} placeholder="Abschlüsse, Zertifikate oder relevante Weiterbildungen"/></label>
          <label>Deine Kompetenzen {comma}<textarea rows={3} {...field("skills")} placeholder="z. B. Projektmanagement, Beratung, Kommunikation"/></label>
          <label>Sprachen {comma}<input {...field("languages")} placeholder="Deutsch, Englisch, Französisch"/></label>
        </section>
        <section className="form-section"><h2>Was du suchst</h2>
          <label>Wunschpositionen und alternative Jobtitel {comma}<input {...field("target_roles")} placeholder="z. B. Projektleitung, Operations, Kundenberatung"/></label>
          <label>Bevorzugter Arbeitsort<input {...field("location")} placeholder="z. B. Zürich und Umgebung"/></label>
          <div className="form-columns"><label>Arbeitsmodell<select {...field("work_model")}><option>Offen</option><option>Remote</option><option>Hybrid</option><option>Vor Ort</option></select></label>
            <label>Gewünschtes Pensum<select {...field("employment_percent")}><option>Flexibel</option><option>80–100 %</option><option>60–80 %</option><option>40–60 %</option><option>20–40 %</option></select></label></div>
        </section>
        <details className="form-section"><summary>Genauer festlegen: Branchen, Werte, Lohn und Prioritäten</summary>
          <label>Bevorzugte Branchen {comma}<input {...field("preferred_industries")} placeholder="z. B. Bildung, Gesundheit, öffentliche Verwaltung"/></label>
          <label>Begriffe oder Tätigkeiten, die wir ausschliessen sollen {comma}<input {...field("exclude_terms")} placeholder="z. B. Kaltakquise, Schichtarbeit"/></label>
          <label>Interessen und bevorzugte Aufgaben {comma}<input {...field("interests")} placeholder="Welche Themen, Aufgaben und Tätigkeiten interessieren dich?"/></label>
          <label>Deine beruflichen Werte {comma}<input {...field("values")} placeholder="z. B. Vertrauen, Sinn, Zusammenarbeit, Autonomie"/></label>
          <label>In welchem Umfeld kannst du gut arbeiten?<input {...field("preferred_environment")} placeholder="z. B. klare Ziele, respektvolle Zusammenarbeit, Gestaltungsspielraum …"/></label>
          <div className="form-columns"><label>Gehaltsvorstellung<input {...field("salary_expectation")} placeholder="Optional"/></label>
            <label>Suchsprachen<select {...field("search_language")}><option>Deutsch und Englisch</option><option>Deutsch</option><option>Englisch</option><option>Französisch und Deutsch</option><option>Mehrsprachig / offen</option></select></label></div>
          <fieldset className="profile-priorities"><legend>Wie wichtig sind dir diese Aspekte?</legend>
            {PRIORITIES.map((item) => <label key={item.key}><span>{item.label}</span><select value={priorities[item.key] ?? ""} onChange={(event) => setPriorities((current) => ({ ...current, [item.key]: Number(event.target.value) }))}>
              <option value="">Keine Angabe</option><option value={1}>1 · weniger wichtig</option><option value={2}>2</option><option value={3}>3</option><option value={4}>4</option><option value={5}>5 · sehr wichtig</option></select></label>)}
          </fieldset>
        </details>
        <div className="form-footer"><p>{message && <span role="status" className={wrong ? "status-error" : "status-success"}>{status === "saved" && <CheckCircle2 size={15}/>} {message}</span>}</p>
          <button className="primary-button" type="submit" disabled={status === "loading" || status === "failed" || status === "saving"}>{status === "saving" ? <LoaderCircle size={16} className="spin"/> : <Save size={16}/>} Profil lokal speichern</button></div>
      </form>
    </main>
  );
}
