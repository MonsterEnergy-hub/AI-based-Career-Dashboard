"use client";
import { ExternalLink } from "lucide-react";
import type { Training } from "./types";

export default function TrainingCard({ training, onChange }: { training: Training; onChange: (training: Training, change: Partial<Pick<Training, "status" | "user_rating">>) => void }) {
  const facts = [["Abschluss", training.degree], ["Dauer", training.duration], ["Aufwand", training.workload], ["Kosten", training.cost], ["Start", training.start], ["Ort", training.location]].filter(([, value]) => value);
  const saved = training.status === "gemerkt";
  const hidden = training.status === "ausgeblendet";
  return <article className="job-result">
    <div className="job-score" aria-label={"Score " + training.score + " von 10"}><strong>{training.score}</strong><span>KI von 10</span></div>
    <div className="job-body">
      <h3>{training.title}</h3>
      <p className="job-where">{training.provider}</p>
      {training.summary && <p>{training.summary}</p>}
      {training.gap && <p><b>Bringt dich weiter bei:</b> {training.gap}</p>}
      {training.reason && <p><b>Einschätzung des Gremiums:</b> {training.reason}</p>}
      {facts.length > 0 && <dl className="training-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
      <fieldset className="likert"><legend>Deine Bewertung</legend><span>passt nicht</span>
        {[1, 2, 3, 4, 5].map((value) => <button key={value} type="button" aria-pressed={training.user_rating === value} aria-label={value + " von 5"} onClick={() => onChange(training, { user_rating: training.user_rating === value ? null : value })}>{value}</button>)}
        <span>passt sehr</span></fieldset>
      <div className="job-actions">
        <button type="button" className="dash-secondary" aria-pressed={saved} onClick={() => onChange(training, { status: saved ? "neu" : "gemerkt" })}>{saved ? "Gemerkt ✓" : "Merken"}</button>
        <button type="button" className="dash-secondary" onClick={() => onChange(training, { status: hidden ? "neu" : "ausgeblendet" })}>{hidden ? "Wieder zeigen" : "Ausblenden"}</button>
        <a href={training.url} target="_blank" rel="noreferrer">Zum Anbieter <ExternalLink size={14}/></a>
      </div>
      <p className="dash-muted">Von der KI gefunden. Prüfe Preis, Termine und Zulassung beim Anbieter.</p>
    </div>
  </article>;
}
