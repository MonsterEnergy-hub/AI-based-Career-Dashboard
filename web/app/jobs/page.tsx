"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { apiRequest } from "../../lib/api";
import JobCard from "../dashboard/job-card";
import { categoriesFor, errorText, json, labelOf, moveApplication, type Application, type Job } from "../dashboard/types";
import ApplicationDetails from "./application-details";
import JobEvaluation, { type DetailedJob, type EvaluationResult, type Provider } from "./evaluation";
import "../dashboard/dashboard.css";

const NEW = "neu";
const FULL = { min_ai_score: 1, max_ai_score: 10, min_user_rating: 1, max_user_rating: 5 };
type Filter = typeof FULL;
const FILTERS: { label: string; from: keyof Filter; to: keyof Filter; max: number }[] = [
  { label: "KI-Score", from: "min_ai_score", to: "max_ai_score", max: 10 },
  { label: "Deine Bewertung", from: "min_user_rating", to: "max_user_rating", max: 5 },
];

/** Alle Stellen an einem Ort: neue Treffer und alles, was schon abgelegt ist. */
export default function JobsPage() {
  const [jobs, setJobs] = useState<DetailedJob[] | null>(null);
  const [applications, setApplications] = useState<Application[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [view, setView] = useState<string>(NEW);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("weighted_fit");
  const [filter, setFilter] = useState<Filter>(FULL);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setView(new URLSearchParams(window.location.search).get("ansicht") || NEW);
    apiRequest<Application[]>("/applications").then(setApplications).catch((reason: unknown) => setError(errorText(reason, "Stellen konnten nicht geladen werden.")));
    apiRequest<Provider[]>("/providers").then((rows) => setProviders(rows.filter((item) => String(item.id) !== "codex"))).catch(() => undefined);
  }, []);
  const load = useCallback(async () => {
    const params = new URLSearchParams({ sort_by: sort });
    for (const key of Object.keys(FULL) as (keyof Filter)[]) if (filter[key] !== FULL[key]) params.set(key, String(filter[key]));
    try { setJobs(await apiRequest<DetailedJob[]>("/jobs?" + params)); setError(""); }
    catch (reason) { setJobs((old) => old ?? []); setError(errorText(reason, "Stellen konnten nicht geladen werden.")); }
  }, [filter, sort]);
  useEffect(() => { void load(); }, [load]);

  async function guarded(action: () => Promise<void>) {
    setError(""); setNotice("");
    try { await action(); } catch (reason) { setError(errorText(reason, "Die Änderung konnte nicht gespeichert werden.")); }
  }
  const replace = (updated: Application) => setApplications((rows) => rows.some((item) => item.id === updated.id) ? rows.map((item) => item.id === updated.id ? updated : item) : [updated, ...rows]);
  const patchJob = (id: string, change: Partial<DetailedJob>) => setJobs((rows) => rows?.map((item) => item.id === id ? { ...item, ...change } : item) ?? null);
  const categorize = (job: Job, status: string) => guarded(async () => {
    const existing = known.get(job.id);
    replace(existing ? await moveApplication(existing, status) : await apiRequest<Application>("/applications", json("POST", { job_id: job.id, status })));
    setNotice("Abgelegt unter «" + labelOf(status) + "».");
  });
  const rate = (job: Job, rating: number | null) => guarded(async () => {
    await apiRequest(`/jobs/${job.id}/ratings`, json("PATCH", { ai_fit_score: job.ai_fit_score, user_rating: rating }));
    patchJob(job.id, { user_rating: rating });
  });
  function open(next: string) {
    setView(next); setNotice("");
    window.history.replaceState(null, "", next === NEW ? "/jobs" : "/jobs?ansicht=" + encodeURIComponent(next));
  }

  const known = new Map(applications.map((item) => [item.job_id, item]));
  const words = query.trim().toLocaleLowerCase("de");
  const matching = (jobs ?? []).filter((job) => [job.title, job.company.name, job.location ?? ""].join(" ").toLocaleLowerCase("de").includes(words));
  const inView = (status: string) => matching.filter((job) => (known.get(job.id)?.status ?? NEW) === status);
  const categories = [{ label: "Neu", status: NEW, empty: "Keine neuen Treffer. Starte im Dashboard eine Suche." }, ...categoriesFor(applications.map((item) => item.status))];
  const shown = inView(view);
  const narrowed = Boolean(words) || Object.entries(FULL).some(([key, value]) => filter[key as keyof Filter] !== value);

  return <main className="dash stellen">
    <Link href="/" className="back-link"><ArrowLeft size={16}/> Zurück zum Dashboard</Link>
    <h1>Deine Stellen</h1>
    <div className="ikigai-tabs" role="group" aria-label="Kategorie">
      {categories.map((item) => <button key={item.status} type="button" aria-pressed={view === item.status} onClick={() => open(item.status)}><strong>{inView(item.status).length}</strong> <span>{item.label}</span></button>)}
    </div>
    <div className="stellen-tools">
      <input type="search" aria-label="Stellen durchsuchen" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Titel, Firma oder Ort"/>
      <select aria-label="Sortieren nach" value={sort} onChange={(event) => setSort(event.target.value)}><option value="weighted_fit">Nach deiner Gewichtung</option><option value="ai_score">Höchster KI-Score</option><option value="user_rating">Deine beste Bewertung</option><option value="newest">Neueste zuerst</option></select>
    </div>
    <details className="job-more"><summary>Nach Bewertung filtern</summary>
      {FILTERS.map(({ label, from, to, max }) => <div className="stellen-range" key={from}><strong>{label}</strong>
        {([[from, "von"], [to, "bis"]] as const).map(([key, word]) => <label key={key}>{word} <select value={filter[key]} onChange={(event) => setFilter({ ...filter, [key]: Number(event.target.value) })}>{Array.from({ length: max }, (_, index) => <option key={index + 1}>{index + 1}</option>)}</select></label>)}
      </div>)}
      <p className="dash-muted">Ohne Bewertung erscheint eine Stelle nur, wenn der ganze Bereich gewählt ist.</p>
      <button type="button" className="dash-secondary" onClick={() => setFilter(FULL)}>Filter zurücksetzen</button>
    </details>
    {error && <p className="dash-error" role="alert">{error}</p>}
    {notice && <p className="dash-notice" role="status">{notice}</p>}
    {jobs === null ? <p className="dash-muted">Stellen werden geladen …</p>
      : shown.length === 0 && <p className="dash-muted">{narrowed ? "Hier passt keine Stelle zu deiner Eingabe." : categories.find((item) => item.status === view)?.empty}</p>}
    {shown.map((job) => {
      const application = known.get(job.id);
      return <JobCard key={job.id} job={job} application={application} onCategory={(item, status) => void categorize(item, status)} onRate={(item, value) => void rate(item, value)}>
        {application && <ApplicationDetails application={application} onChange={replace}/>}
        <JobEvaluation job={job} providers={providers} onEvaluated={(id: string, result: EvaluationResult) => patchJob(id, result)}/>
      </JobCard>;
    })}
  </main>;
}
