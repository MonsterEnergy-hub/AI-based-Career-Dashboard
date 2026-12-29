"use client";
import { FormEvent, useEffect, useState } from "react";
import { apiRequest } from "../../../lib/api";
import { locale } from "../../../lib/i18n";
import { errorText, json } from "../../dashboard/types";

type ImportResult = { status: string; jobs_imported: number; jobs_skipped: number; message: string };
type Log = { id: string; source_type: string; status: string; jobs_imported: number; created_at: string };

/** Öffentliche Stellenlisten übernehmen, ohne KI. */
export default function Sources() {
  const [logs, setLogs] = useState<Log[]>([]);
  const [feed, setFeed] = useState({ company_name: "", career_url: "" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  function load() {
    apiRequest<Log[]>("/research/logs").then(setLogs).catch(() => undefined);
  }
  useEffect(load, []);
  async function run(event: FormEvent, action: () => Promise<string>) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try { setMessage(await action()); load(); } catch (reason) { setError(errorText(reason, "Das hat nicht geklappt.")); } finally { setBusy(false); }
  }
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
    {message && <p className="dash-notice" role="status">{message}</p>}{error && <p className="dash-error" role="alert">{error}</p>}
  </section>;
}
