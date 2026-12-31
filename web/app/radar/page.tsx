"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink, Radar, Trophy } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { t } from "../../lib/i18n";
import RunStatus from "../dashboard/run-status";
import { APPROVAL, errorText, json } from "../dashboard/types";
import "../dashboard/dashboard.css";

type RadarJob = { title: string; url: string; location: string; sure: boolean; new: boolean };
type Row = { name: string; career_url: string; grund: string; blick: string; ort: string; wish: boolean; state: "" | "read" | "unreadable"; jobs: RadarJob[]; elsewhere: number };
type View = { companies: Row[]; checked_at: string | null; rankings: string[]; added?: number };
type Wish = { name: string; career_url: string };
type Provider = { id: string; name: string; connected: boolean };
const VIEWS: Record<string, string> = { handwerk: "Ausgezeichnete Arbeit", innovation: "Innovation", wirkung: "Wirkung", arbeitgeber: "Guter Arbeitgeber" };
const LONG = { timeoutMs: 480_000 };

function Company({ row, busy, kept, onKeep, onRemove, onWish }: {
  row: Row; busy: boolean; kept: Set<string>; onKeep: (row: Row, job: RadarJob) => void; onRemove: (row: Row) => void; onWish: (row: Row) => void;
}) {
  return <li className="dash-card radar-company">
    <div className="radar-head"><h3 translate="no">{row.name}</h3>
      {row.wish ? <span className="radar-tag">Wunschfirma</span> : VIEWS[row.blick] && <span className="radar-tag">{VIEWS[row.blick]}</span>}</div>
    {(row.grund || row.ort) && <p className="dash-muted" translate="no">{[row.grund, row.ort].filter(Boolean).join(" · ")}</p>}
    {row.jobs.length > 0 && <ul className="radar-jobs">{row.jobs.map((job) => <li key={job.url + job.title}>
      {job.new && <b className="radar-new">Neu</b>}
      <a href={job.url} target="_blank" rel="noreferrer" translate="no">{job.title} <ExternalLink size={13}/></a>
      {job.location && <span className="dash-muted" translate="no">{job.location}</span>}
      {!job.sure && <span className="dash-muted">nur teilweise passend</span>}
      <button type="button" className="dash-secondary" disabled={busy || kept.has(job.url + job.title)} aria-label={t(`«${job.title}» zu deinen Stellen legen`)} onClick={() => onKeep(row, job)}>{kept.has(job.url + job.title) ? "Gemerkt ✓" : "Merken"}</button>
    </li>)}</ul>}
    {row.state === "read" && !row.jobs.length && <p className="dash-muted">Gerade nichts Passendes erkannt.</p>}
    {row.state === "unreadable" && <p className="dash-muted">Diese Seite konnte CareerOS nicht lesen. Schau dort selbst nach.</p>}
    {!row.career_url && <p className="dash-muted">Noch ohne Link zur Karriereseite. «Neue Firmen finden» sucht ihn, oder du trägst ihn bei den Wunschfirmen ein.</p>}
    {row.elsewhere > 0 && <p className="dash-muted">{t(`${row.elsewhere} weitere an anderen Orten.`)}</p>}
    <div className="button-row">
      {row.career_url && <a href={row.career_url} target="_blank" rel="noreferrer">Karriereseite <ExternalLink size={13}/></a>}
      {!row.wish && <><button type="button" className="dash-secondary" disabled={busy} aria-label={t(`«${row.name}» als Wunschfirma übernehmen`)} onClick={() => onWish(row)}>Wunschfirma</button>
        <button type="button" className="dash-secondary" disabled={busy} aria-label={t(`«${row.name}» aus dem Radar streichen`)} onClick={() => onRemove(row)}>Streichen</button></>}
    </div>
  </li>;
}

/** Passende Firmen statt Jobportale: eine Liste, die dem Nutzer gehört. */
export default function RadarPage() {
  const [view, setView] = useState<View | null>(null);
  const [run, setRun] = useState<{ id: string; label: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [kept, setKept] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const load = useCallback(async () => setView(await apiRequest<View>("/radar")), []);
  useEffect(() => { load().catch((reason: unknown) => setError(errorText(reason, "Der Firmen-Radar konnte nicht geladen werden."))); }, [load]);

  async function guarded(action: () => Promise<void>) {
    setBusy(true); setError(""); setMessage("");
    try { await action(); } catch (reason) { setError(errorText(reason, "Das hat nicht geklappt.")); }
    finally { setBusy(false); setRun(null); }
  }
  const check = () => guarded(async () => {
    const id = crypto.randomUUID();
    setRun({ id, label: "Karriereseiten werden gelesen …" });
    const next = await apiRequest<View>("/radar/check", json("POST", { run_id: id }), LONG);
    const fresh = next.companies.reduce((sum, row) => sum + row.jobs.filter((job) => job.new).length, 0);
    setView(next); setMessage(fresh ? t(`${fresh} neue Stellen direkt bei den Firmen gefunden.`) : "Nichts Neues seit dem letzten Mal.");
  });
  const discover = () => guarded(async () => {
    const providers = await apiRequest<Provider[]>("/providers", {}, { timeoutMs: 25_000 });
    const provider = providers.find((item) => item.connected && ["claude_code", "codex"].includes(item.id));
    if (!provider) { setError("Verbinde zuerst Claude oder ChatGPT unter «Einstellungen»."); return; }
    let digest: string | null = null;
    try { digest = localStorage.getItem(APPROVAL); } catch { /* dann im Dashboard bestätigen */ }
    if (!digest) { setError("Prüfe zuerst im Dashboard die Kurzfassung deines Profils und klick auf «Geprüft, mitsenden»."); return; }
    const models = await apiRequest<{ models: string[]; recommendation?: { model?: string | null } }>(`/providers/${provider.id}/models?task=chat`, {}, { timeoutMs: 25_000 });
    const id = crypto.randomUUID();
    setRun({ id, label: "Rankings und Firmen werden gesucht …" });
    const next = await apiRequest<View>("/radar/discover", json("POST", { run_id: id, provider: provider.id, model: models.recommendation?.model ?? models.models[0], context_digest: digest }), LONG);
    setView(next); setMessage(next.added ? t(`${next.added} neue Firmen im Radar. Prüf jetzt ihre Karriereseiten.`) : "Diesmal keine neuen Firmen gefunden.");
  });
  const keep = (row: Row, job: RadarJob) => guarded(async () => {
    await apiRequest("/radar/keep", json("POST", { name: row.name, url: job.url, title: job.title }));
    setKept((old) => new Set(old).add(job.url + job.title)); setMessage("Liegt jetzt unter «Deine Stellen».");
  });
  const remove = (row: Row) => guarded(async () => setView(await apiRequest<View>("/radar/remove", json("POST", { name: row.name }))));
  const wish = (row: Row) => guarded(async () => {
    const { companies } = await apiRequest<{ companies: Wish[] }>("/assistant/wish-companies");
    await apiRequest("/assistant/wish-companies", json("PUT", { companies: [...companies, { name: row.name.slice(0, 80), career_url: row.career_url }] }));
    await load();
  });

  const rows = view?.companies ?? [];
  const linked = rows.filter((row) => row.career_url).length;
  return <main className="dash stellen">
    <Link href="/" className="back-link"><ArrowLeft size={16}/> Zurück zum Dashboard</Link>
    <h1>Firmen-Radar</h1>
    <section className="dash-card radar-company radar-top" aria-label="Firmen-Radar steuern">
      <p>Die meisten Stellen entstehen bei den Firmen, nicht auf den Portalen. Hier sammelst du Arbeitgeber, die zu dir passen, und CareerOS schaut direkt bei ihnen nach.</p>
      <div className="button-row">
        <button type="button" className="dash-primary" disabled={busy || !linked} onClick={() => void check()}><Radar size={16}/> Alle Karriereseiten prüfen</button>
        <button type="button" className="dash-secondary" disabled={busy || !view} onClick={() => void discover()}><Trophy size={16}/> Neue Firmen finden</button>
      </div>
      <p className="dash-muted">Prüfen geht ohne KI und kostet nichts von deinem Nutzungslimit. Neue Firmen findet die KI über Fachpreise, Innovations-Rankings, Wirkung und Befragungen von Mitarbeitenden. Dafür gehen deine Richtungen, deine Region, dein Arbeitsweg und die Namen der Firmen im Radar an Claude oder ChatGPT.</p>
      {view?.checked_at && <p className="dash-muted">Zuletzt geprüft: <span translate="no">{new Date(view.checked_at).toLocaleString("de-CH", { dateStyle: "medium", timeStyle: "short" })}</span></p>}
      {run && <RunStatus key={run.id} runId={run.id} label={run.label} onCancel={() => void apiRequest(`/assistant/runs/${run.id}/cancel`, json("POST", {})).catch(() => undefined)}/>}
      {message && <p className="dash-notice" role="status">{message}</p>}{error && <p className="dash-error" role="alert">{error}</p>}
    </section>
    {view && !rows.length && <p className="dash-card">Dein Radar ist noch leer. Klick auf «Neue Firmen finden» oder trag selbst welche ein: <Link href="/einstellungen/suche">Deine Suchregeln</Link></p>}
    <ul className="radar-list" aria-label="Firmen im Radar">{rows.map((row) => <Company key={row.name} row={row} busy={busy} kept={kept} onKeep={(item, job) => void keep(item, job)} onRemove={(item) => void remove(item)} onWish={(item) => void wish(item)}/>)}</ul>
    {Boolean(view?.rankings.length) && <p className="dash-muted">Genutzte Rankings: <span translate="no">{view!.rankings.join(" · ")}</span></p>}
  </main>;
}
