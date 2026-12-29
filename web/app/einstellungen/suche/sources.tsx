"use client";
import { FormEvent, useEffect, useState } from "react";
import { apiRequest } from "../../../lib/api";
import { locale } from "../../../lib/i18n";
import { errorText, json } from "../../dashboard/types";

type Company = { id: string; name: string; industry?: string | null };
type ImportResult = { status: string; jobs_imported: number; jobs_skipped: number; message: string };
type Log = { id: string; source_type: string; status: string; jobs_imported: number; created_at: string };
const EMPTY = { name: "", website_url: "", career_url: "", industry: "" };

/** Unternehmen vormerken und öffentliche Stellenlisten übernehmen, ohne KI. */
export default function Sources() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [logs, setLogs] = useState<Log[]>([]);
  const [company, setCompany] = useState(EMPTY);
  const [feed, setFeed] = useState({ company_name: "", career_url: "" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  function load() {
    apiRequest<Company[]>("/companies").then(setCompanies).catch(() => undefined);
    apiRequest<Log[]>("/research/logs").then(setLogs).catch(() => undefined);
  }
  useEffect(load, []);
  async function run(event: FormEvent, action: () => Promise<string>) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try { setMessage(await action()); load(); } catch (reason) { setError(errorText(reason, "Das hat nicht geklappt.")); } finally { setBusy(false); }
  }
  const saveCompany = async () => {
    await apiRequest("/companies", json("POST", { name: company.name, website_url: company.website_url || null, career_url: company.career_url || null, industry: company.industry || null }));
    setCompany(EMPTY); return "Unternehmen gespeichert.";
  };
  const importFeed = async () => (await apiRequest<ImportResult>("/research/ats/import", json("POST", feed))).message;

  return <section className="dash-card rules" aria-labelledby="sources-title">
    <h2 id="sources-title">Eigene Quellen</h2>
    <p className="dash-muted">Hol offene Stellen direkt von der Karriereseite eines Unternehmens. Das geht ohne KI.</p>
    <details><summary>Stellen von einer Karriereseite holen</summary>
      <form className="rule-form" onSubmit={(event) => void run(event, importFeed)}>
        <label>Unternehmen<input required value={feed.company_name} onChange={(event) => setFeed({ ...feed, company_name: event.target.value })}/></label>
        <label>Link zur Stellenliste<input required type="url" value={feed.career_url} onChange={(event) => setFeed({ ...feed, career_url: event.target.value })} placeholder="https://"/></label>
        <p className="dash-muted">Unterstützt: Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Recruitee, Personio und Teamtailor. Zugriffssperren, Login-Schranken oder Rate-Limits werden nicht umgangen.</p>
        <div className="button-row"><button className="dash-primary" disabled={busy}>{busy ? "Quelle wird geprüft …" : "Stellen holen"}</button></div>
      </form>
      {logs.length > 0 && <ul className="source-log">{logs.slice(0, 5).map((log) => <li key={log.id}>{log.source_type} · {log.status} · {log.jobs_imported} importiert · {new Date(log.created_at).toLocaleString(locale)}</li>)}</ul>}
    </details>
    <details><summary>Unternehmen vormerken</summary>
      <form className="rule-form" onSubmit={(event) => void run(event, saveCompany)}>
        <label>Name<input required value={company.name} onChange={(event) => setCompany({ ...company, name: event.target.value })}/></label>
        <label>Website (optional)<input value={company.website_url} onChange={(event) => setCompany({ ...company, website_url: event.target.value })}/></label>
        <label>Karriereseite (optional)<input value={company.career_url} onChange={(event) => setCompany({ ...company, career_url: event.target.value })}/></label>
        <label>Branche (optional)<input value={company.industry} onChange={(event) => setCompany({ ...company, industry: event.target.value })}/></label>
        <div className="button-row"><button className="dash-primary" disabled={busy}>Unternehmen speichern</button></div>
      </form>
      {companies.length > 0 && <p className="dash-muted">{companies.map((item) => item.name + (item.industry ? " (" + item.industry + ")" : "")).join(", ")}</p>}
    </details>
    {message && <p className="dash-notice" role="status">{message}</p>}{error && <p className="dash-error" role="alert">{error}</p>}
  </section>;
}
