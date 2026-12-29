"use client";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { categoriesFor, type Application, type Job } from "./types";

const CIRCLES = [["begeistert", "Begeistert"], ["koennen", "Können"], ["welt", "Welt"], ["bezahlt", "Bezahlt"]] as const;
const ANSWERS: Record<string, readonly [string, string]> = { ja: ["✓", "ja"], teils: ["~", "teils"], nein: ["✗", "nein"], unklar: ["?", "unklar"] };

/** Die vier Ikigai-Kreise: Das Zeichen steht auch als Wort da, Farbe allein sagt nichts. */
function Circles({ values }: { values: Record<string, string> }) {
  return <ul className="job-circles" aria-label="Ikigai-Kreise">{CIRCLES.filter(([key]) => ANSWERS[values[key]]).map(([key, label]) =>
    <li key={key} className={"circle-" + values[key]}><b aria-hidden="true">{ANSWERS[values[key]][0]}</b> {label} <small>{ANSWERS[values[key]][1]}</small></li>)}</ul>;
}

export default function JobCard({ job, application, onCategory, onRate, children }: {
  job: Job; application?: Application; children?: React.ReactNode;
  onCategory: (job: Job, status: string) => void; onRate: (job: Job, rating: number | null) => void;
}) {
  return <article className="job-result">
    <div className="job-score" aria-label={job.ai_fit_score ? "Score " + job.ai_fit_score + " von 10" : "Noch kein Score"}><strong>{job.ai_fit_score ?? "–"}</strong><span>{job.ai_fit_score ? "KI von 10" : "ohne Score"}</span></div>
    <div className="job-body">
      <h3>{job.title}</h3>
      <p className="job-where">{[job.company.name, job.location, job.employment_percent, job.work_model].filter(Boolean).join(" · ")}</p>
      {job.company.description && <p><b>Firma:</b> {job.company.description}</p>}
      {job.description && <p><b>Stelle:</b> {job.description.length > 420 ? job.description.slice(0, 420) + "…" : job.description}</p>}
      {job.ai_fit_details?.circles && <Circles values={job.ai_fit_details.circles}/>}
      {job.ai_fit_rationale && <p><b>KI-Einschätzung zum Score:</b> {job.ai_fit_rationale}</p>}
      <fieldset className="likert"><legend>Deine Bewertung</legend><span>passt nicht</span>
        {[1, 2, 3, 4, 5].map((value) => <button key={value} type="button" aria-pressed={job.user_rating === value} aria-label={value + " von 5"} onClick={() => onRate(job, job.user_rating === value ? null : value)}>{value}</button>)}
        <span>passt sehr</span></fieldset>
      <div className="job-actions">
        <select aria-label={"Kategorie für " + job.title} value={application?.status ?? ""} onChange={(event) => event.target.value && onCategory(job, event.target.value)}>
          <option value="" disabled>Ablegen unter …</option>
          {categoriesFor([application?.status]).map((item) => <option key={item.status} value={item.status}>{item.label}</option>)}
        </select>
        <a href={job.original_url} target="_blank" rel="noreferrer">Originalinserat <ExternalLink size={14}/></a>
        <Link href={"/lebenslauf?stelle=" + encodeURIComponent(job.id)}>Lebenslauf anpassen</Link>
        {job.verification_status === "Unverifiziert" && <span className="dash-muted">Noch nicht geprüft</span>}
      </div>
      {children}
    </div>
  </article>;
}
