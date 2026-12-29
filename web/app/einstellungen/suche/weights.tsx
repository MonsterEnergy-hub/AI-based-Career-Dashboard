"use client";
import { useEffect, useState } from "react";
import { apiRequest } from "../../../lib/api";
import { errorText, json } from "../../dashboard/types";

type Profile = Record<string, unknown> & { preferences?: Record<string, unknown> | null };
const CRITERIA = [
  ["ikigai", "Ikigai-Passung", "Interessen, Werte und Sinn"], ["skills", "Fähigkeiten & Erfahrung", "Kompetenzen und bisherige Erfolge"],
  ["culture", "Unternehmenswerte & Kultur", "Arbeitsumfeld und Führungsstil"], ["salary", "Gehalt", "Vergütung und Entwicklung"],
  ["location", "Standort & Pendeldistanz", "Region und Erreichbarkeit"], ["work_model", "Remote & Arbeitsmodell", "Flexibilität und Präsenz"],
  ["industry", "Branche & Tätigkeitsfeld", "Aufgaben und Themen"], ["growth", "Entwicklungspotenzial", "Lernen und Karriereperspektive"],
] as const;
type Weights = Record<(typeof CRITERIA)[number][0], number>;
type Insight = { ready: boolean; message: string; suggested_weights: Partial<Weights> | null };
const DEFAULTS: Weights = { ikigai: 5, skills: 5, culture: 4, salary: 3, location: 3, work_model: 3, industry: 4, growth: 4 };

export default function WeightsPanel() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [saved, setSaved] = useState<Weights>(DEFAULTS);
  const [weights, setWeights] = useState<Weights>(DEFAULTS);
  const [insight, setInsight] = useState<Insight | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    apiRequest<Profile | null>("/profile").then((row) => {
      const stored = { ...DEFAULTS, ...(row?.preferences?.search_weights as Partial<Weights> | undefined) };
      setProfile(row); setSaved(stored); setWeights(stored);
    }).catch((reason: unknown) => setError(errorText(reason, "Die Gewichtung konnte nicht geladen werden.")));
    apiRequest<Insight>("/jobs/preferences/insights").then(setInsight).catch(() => undefined);
  }, []);
  const changed = CRITERIA.some(([key]) => weights[key] !== saved[key]);

  async function save() {
    setBusy(true); setError(""); setMessage("");
    try {
      setProfile(await apiRequest<Profile>("/profile", json("PUT", { ...profile, preferences: { ...(profile?.preferences ?? {}), search_weights: weights }, change_note: "Suchgewichtung angepasst" })));
      setSaved(weights); setMessage("Gewichtung gespeichert. Gib dein Profil im KI-Chat neu frei.");
    } catch (reason) { setError(errorText(reason, "Die Gewichtung konnte nicht gespeichert werden.")); }
    finally { setBusy(false); }
  }

  return <section className="dash-card rules" aria-labelledby="weights-title">
    <h2 id="weights-title">Was wie viel zählt</h2>
    <p className="dash-muted">1 = wenig, 5 = sehr viel. Das sortiert «Deine Stellen» nach deiner Gewichtung und hilft der KI beim Einschätzen.</p>
    <details><summary>8 Gewichte anpassen</summary>
      {CRITERIA.map(([key, label, hint]) => <label className="weight" key={key}><span><strong>{label}</strong> <small>{hint}</small></span>
        <select disabled={!profile} value={weights[key]} onChange={(event) => { setWeights({ ...weights, [key]: Number(event.target.value) }); setMessage(""); }}>{[1, 2, 3, 4, 5].map((value) => <option key={value}>{value}</option>)}</select></label>)}
      {insight && <p className="dash-muted">{insight.message}</p>}
      {insight?.ready && insight.suggested_weights && <div className="button-row"><button type="button" className="dash-secondary" disabled={!profile} onClick={() => setWeights({ ...weights, ...insight.suggested_weights })}>Vorschlag aus deinen Bewertungen einsetzen</button></div>}
    </details>
    {changed && <><p className="dash-muted">Nach dem Speichern bestätigst du dein Profil im KI-Chat einmal neu.</p>
      <div className="button-row"><button type="button" className="dash-primary" disabled={busy} onClick={() => void save()}>Gewichtung speichern</button><button type="button" className="dash-secondary" onClick={() => setWeights(saved)}>Verwerfen</button></div></>}
    {message && <p className="dash-notice" role="status">{message}</p>}{error && <p className="dash-error" role="alert">{error}</p>}
  </section>;
}
