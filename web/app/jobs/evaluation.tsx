"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw, ShieldCheck, Sparkles } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { locale } from "../../lib/i18n";
import type { Job } from "../dashboard/types";

export type Provider = { id: "openai" | "anthropic" | "gemini" | "claude_code"; name: string; connected: boolean; storage: string };
/** Eine Stelle mit den gespeicherten Einzelheiten der KI-Bewertung. */
export type DetailedJob = Job & {
  ranking_score: number | null;
  ai_fit_details: { company_fit_score?: number; job_fit_score?: number; ikigai_fit_score?: number; company_fit_rationale?: string; job_fit_rationale?: string; ikigai_fit_rationale?: string; strengths?: string[]; gaps?: string[]; risks?: string[]; evidence?: string[]; unknowns?: string[]; recommendation?: string; confidence?: string } | null;
  ai_fit_provider: string | null; ai_fit_model: string | null; ai_fit_evaluated_at: string | null;
};
const confidenceLabels: Record<string, string> = { low: "Gering", medium: "Mittel", high: "Hoch" };
const findingLabels: Record<string, string> = {
  email: "E-Mail-Adresse", phone: "Telefonnummer", swiss_ahv: "AHV-Nummer",
  iban: "IBAN", street_address: "Strassenadresse", postal_address: "Postadresse",
  name: "Name", manual_personal: "Zusätzliche private Angabe",
};

type Preview = {
  payload: Record<string, unknown>; findings: { category: string; placeholder: string }[];
  review_digest: string; review_token: string | null; profile_review_required: boolean; career_context_required: boolean; provider: string; model: string;
  requires_manual_confirmation: boolean; notice: string;
};
export type EvaluationResult = {
  ai_fit_score: number; ai_fit_rationale: string; ai_fit_details: DetailedJob["ai_fit_details"];
  ai_fit_provider: string; ai_fit_model: string; ai_fit_evaluated_at: string; user_rating: number | null;
};

function EvaluationPanel({ job, providers, onEvaluated }: { job: DetailedJob; providers: Provider[]; onEvaluated: (id: string, result: EvaluationResult) => void }) {
  const available = providers.filter((provider) => provider.connected);
  const [provider, setProvider] = useState<Provider["id"] | "">((available[0]?.id ?? ""));
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState("");
  const [manualPrivateValuesText, setManualPrivateValuesText] = useState("");
  const manualPrivateValues = manualPrivateValuesText.split(/\r?\n/).map(value=>value.trim()).filter(Boolean);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState<"models" | "preview" | "evaluate" | "">("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!provider) {
      const firstConnected = providers.find(item => item.connected);
      if (firstConnected) setProvider(firstConnected.id);
    }
  }, [providers, provider]);

  useEffect(() => {
    setPreview(null); setConfirmed(false); setModels([]); setModel("");
    if (!provider) return;
    setBusy("models"); setMessage(""); setError(false);
    apiRequest<{ models: string[]; recommendation?: { model: string | null; quality_tier: string; reason: string } }>(`/providers/${provider}/models?task=job_evaluation`, {}, { timeoutMs: 20_000 })
      .then((data) => { setModels(data.models); if (data.models.length) setModel(data.recommendation?.model ?? data.models[0]); })
      .catch((err: unknown) => { setError(true); setMessage(err instanceof Error ? err.message : "Modellliste konnte nicht geladen werden."); })
      .finally(() => setBusy(""));
  }, [provider]);

  async function createPreview() {
    if (!provider || !model) return;
    setBusy("preview"); setMessage(""); setError(false); setPreview(null); setConfirmed(false);
    try {
      const data = await apiRequest<Preview>(`/jobs/${job.id}/ai-evaluation/preview`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, model, manual_private_values: manualPrivateValues }),
      }, { timeoutMs: 25_000 });
      setPreview(data);
      if (data.profile_review_required) {
        setError(true); setMessage("Dein Karriereprofil ist noch nicht für KI freigegeben. Bitte prüfe es zuerst unter «Deine Unterlagen → Erweitert».");
      } else if (data.career_context_required) {
        setError(true); setMessage("Für eine sinnvolle Passungsbewertung braucht CareerOS ein freigegebenes Karriereprofil oder mindestens eine freigegebene Wissensquelle.");
      }
    } catch (err) {
      setError(true); setMessage(err instanceof Error ? err.message : "Vorschau konnte nicht erstellt werden.");
    } finally { setBusy(""); }
  }

  async function runEvaluation() {
    if (!preview || !confirmed || preview.profile_review_required || preview.career_context_required || !preview.review_token) return;
    setBusy("evaluate"); setMessage(""); setError(false);
    try {
      const result = await apiRequest<EvaluationResult>(`/jobs/${job.id}/ai-evaluation`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, model, manual_private_values: manualPrivateValues, review_token: preview.review_token, confirmed_by_user: true }),
      }, { timeoutMs: 200_000 });
      onEvaluated(job.id, result);
      setMessage("KI-Bewertung gespeichert. Deine persönliche Bewertung wurde nicht verändert.");
      setPreview(null); setConfirmed(false);
    } catch (err) {
      setError(true); setMessage(err instanceof Error ? err.message : "KI-Bewertung fehlgeschlagen.");
    } finally { setBusy(""); }
  }

  return <div className="ai-evaluation-panel">
    <div className="ai-evaluation-heading"><div><span className="eyebrow">TRANSPARENTE KI-ANALYSE</span><strong>Unternehmen, Stelle und Ikigai getrennt bewerten</strong></div><ShieldCheck size={18}/></div>
    {available.length === 0 ? <p className="ai-evaluation-note">Noch kein KI-Anbieter verbunden. Verbinde OpenAI, Claude oder Gemini zuerst unter <Link href="/einstellungen">Einstellungen</Link>.</p> : <>
      <div className="ai-evaluation-selects">
        <label>KI-Anbieter<select value={provider} onChange={e=>setProvider(e.target.value as Provider["id"])}>{available.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Modell<select value={model} onChange={e=>{setModel(e.target.value);setPreview(null);setConfirmed(false);}} disabled={busy==="models" || models.length===0}><option value="">{busy==="models"?"Modelle werden geladen …":"Modell wählen"}</option>{models.map(item=><option key={item} value={item}>{item}</option>)}</select></label>
      </div>
      <p className="ai-evaluation-note">Es entstehen nur dann API-Kosten, wenn du nach Prüfung der Vorschau ausdrücklich auf «KI-Bewertung starten» klickst.</p>
      <label className="ai-manual-redaction">Zusätzliche private Angaben lokal markieren <span>Optional · eine Angabe pro Zeile</span><textarea value={manualPrivateValuesText} onChange={e=>{setManualPrivateValuesText(e.target.value);setPreview(null);setConfirmed(false);}} placeholder={"Zum Beispiel:\nVorname Nachname\nMeine private Strasse 12\nPersönliche Kennung"} rows={3}/><small>Diese Angaben werden nur auf deinem Gerät zum Ersetzen durch Platzhalter verwendet. Sie werden nicht an den KI-Anbieter übertragen.</small></label>
      <button className="secondary-button" onClick={createPreview} disabled={!provider || !model || busy!==""}><RefreshCw size={13} className={busy==="preview"?"spin":""}/> {busy==="preview"?"Vorschau wird lokal vorbereitet …":"Redigierte Datenvorschau erstellen"}</button>
      {preview && <div className="ai-preview">
        <div className="ai-preview-summary"><strong><ShieldCheck size={14}/> Lokale Datenschutzprüfung</strong><span>{preview.findings.length} erkannte Angaben durch Platzhalter ersetzt</span></div>
        {preview.profile_review_required && <p className="status-error">Das Karriereprofil muss zuerst manuell freigegeben werden.</p>}
        {preview.career_context_required && <p className="status-error">Bitte lege zuerst ein Karriereprofil oder freigegebene Wissensquellen an.</p>}
        <p className="ai-evaluation-note">{preview.notice}</p>
        {preview.findings.length>0 && <div className="ai-placeholder-list">{preview.findings.map((finding,index)=><span key={index}>{findingLabels[finding.category] ?? "Persönliche Angabe"}: {finding.placeholder}</span>)}</div>}
        <details><summary>Vollständige Daten ansehen, die übertragen würden</summary><pre>{JSON.stringify(preview.payload,null,2)}</pre></details>
        <label className="ai-confirm-label"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} disabled={preview.profile_review_required || preview.career_context_required}/> Ich habe die vollständige redigierte Vorschau geprüft und bestätige die einmalige Übertragung an {providers.find(item=>item.id===provider)?.name}.</label>
        <button className="primary-button" onClick={runEvaluation} disabled={!confirmed || busy!=="" || preview.profile_review_required || preview.career_context_required || !preview.review_token}><Sparkles size={14}/> {busy==="evaluate"?"Bewertung läuft …":"KI-Bewertung starten"}</button>
      </div>}
    </>}
    {message && <p className={error?"status-error":"status-success"}>{message}</p>}
  </div>;
}

/** Zugeklappt unter der Stelle: Begründungen der KI und, auf Wunsch, eine neue Bewertung. */
export default function JobEvaluation({ job, providers, onEvaluated }: { job: DetailedJob; providers: Provider[]; onEvaluated: (id: string, result: EvaluationResult) => void }) {
  const [active, setActive] = useState(false);
  const details = job.ai_fit_details;
  const fits = ([["Unternehmens-Fit", details?.company_fit_score, details?.company_fit_rationale], ["Stellen-Fit", details?.job_fit_score, details?.job_fit_rationale], ["Ikigai-Fit", details?.ikigai_fit_score, details?.ikigai_fit_rationale]] as const).filter(([, score]) => score);
  const lists = ([["Stärken", details?.strengths], ["Entwicklungslücken", details?.gaps], ["Risiken", details?.risks], ["Belege", details?.evidence], ["Offene Fragen", details?.unknowns]] as const).filter(([, items]) => items?.length);
  return <details className="job-more"><summary>KI-Einschätzung im Detail</summary>
    {job.ranking_score !== null && <p>{"Nach deiner Gewichtung: " + job.ranking_score + " von 100"}</p>}
    {fits.length > 0 && <div className="job-fit-breakdown">{fits.map(([label, score, reason]) => <section key={label}><span>{label}</span><strong>{score}/5</strong><small>{reason ?? "Noch keine separate Begründung verfügbar."}</small></section>)}</div>}
    {lists.length > 0 && <div className="ai-detail-grid">{lists.map(([label, items]) => <div key={label}><strong>{label}</strong><ul>{items?.map((item, index) => <li key={index}>{item}</li>)}</ul></div>)}</div>}
    {details?.recommendation && <p>{details.recommendation}</p>}
    {job.ai_fit_provider && <p className="dash-muted">{[job.ai_fit_provider, job.ai_fit_model, job.ai_fit_evaluated_at && new Date(job.ai_fit_evaluated_at).toLocaleDateString(locale)].filter(Boolean).join(" · ")}{details?.confidence && <> · Konfidenz: {confidenceLabels[details.confidence] ?? "Nicht angegeben"}</>}</p>}
    <button type="button" className="dash-secondary" aria-expanded={active} onClick={() => setActive(!active)}><Sparkles size={14}/>{job.ai_fit_score === null ? "KI-Passung berechnen" : "KI-Bewertung aktualisieren"}</button>
    {active && <EvaluationPanel job={job} providers={providers} onEvaluated={(id, result) => { onEvaluated(id, result); setActive(false); }}/>}
  </details>;
}
