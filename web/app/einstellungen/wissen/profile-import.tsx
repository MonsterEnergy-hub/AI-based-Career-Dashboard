"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LoaderCircle, Plus, Sparkles, UserCheck, X } from "lucide-react";
import { apiRequest } from "../../../lib/api";
import { t } from "../../../lib/i18n";

type Entry = { title: string; employer: string; period: string };
type Found = { full_name: string; work_history: (Entry & { known: boolean })[]; education: (Entry & { known: boolean })[]; skills: string[]; languages: string[] };
type Row = Entry & { known: boolean; use: boolean };
type Lists = "work_history" | "education";
type Provider = { id: string; name: string; connected: boolean; reads_documents?: boolean };

const rowsOf = (rows: Found["work_history"]): Row[] => rows.map((row) => ({ ...row, use: !row.known }));
const words = (value: string) => value.split(/[,\n;]/).map((item) => item.trim()).filter(Boolean);
const post = (body: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const errorText = (reason: unknown, fallback: string) => reason instanceof Error ? reason.message : fallback;
const TITLES: Record<Lists, string> = { work_history: "Berufsstationen", education: "Ausbildung und Weiterbildungen" };

/** Zeigt, was in einer Unterlage erkannt wurde. Ins Profil kommt nur, was der Nutzer hier prüft und übernimmt. */
export default function ProfileImport({ itemId, title, fresh, onClose, onApplied }: { itemId: string; title: string; /** Eben hinzugefügt */ fresh: boolean; onClose: () => void; onApplied: () => void }) {
  const box = useRef<HTMLElement>(null);
  const [name, setName] = useState("");
  const [rows, setRows] = useState<Record<Lists, Row[]>>({ work_history: [], education: [] });
  const [skills, setSkills] = useState("");
  const [languages, setLanguages] = useState("");
  const [busy, setBusy] = useState<"load" | "ai" | "apply" | "">("load");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  /** Steigt, sobald der Nutzer nicht mehr auf die KI warten will; eine späte Antwort überschreibt dann nichts. */
  const reading = useRef(0);
  const [done, setDone] = useState("");
  const [providers, setProviders] = useState<Provider[]>([]);
  const [provider, setProvider] = useState("");
  const [preview, setPreview] = useState<{ text: string; digest: string } | null>(null);
  const [confirmed, setConfirmed] = useState(false);

  const show = useCallback((found: Found) => {
    // Die KI sieht den Namen nie. Der auf dem Computer erkannte bleibt stehen.
    setName((current) => found.full_name || current); setSkills(found.skills.join(", ")); setLanguages(found.languages.join(", "));
    setRows({ work_history: rowsOf(found.work_history), education: rowsOf(found.education) });
  }, []);

  const readWithAi = useCallback(async (reader: string, path: "ai" | "ai-auto", body: object) => {
    const run = ++reading.current;
    setBusy("ai"); setError(""); setNote("");
    try {
      const models = await apiRequest<{ models: string[]; recommendation?: { model?: string | null } }>(`/providers/${reader}/models?task=job_evaluation`, {}, { timeoutMs: 25_000 });
      if (run !== reading.current) return;
      const found = await apiRequest<Found>(`/profile-import/${itemId}/${path}`, post({
        provider: reader, model: models.recommendation?.model ?? models.models[0], ...body,
      }), { timeoutMs: 200_000 });
      if (run !== reading.current) return;
      show(found); setPreview(null); setNote("Von deiner KI gelesen. Bitte prüfe die Angaben.");
    } catch (reason) { if (run === reading.current) setError(errorText(reason, "Die KI konnte die Unterlage nicht lesen.")); }
    finally { if (run === reading.current) setBusy(""); }
  }, [itemId, show]);

  useEffect(() => {
    let current = true;
    const local = apiRequest<Found>(`/profile-import/${itemId}`).then((found) => { if (current) show(found); })
      .catch((reason: unknown) => { if (current) setError(errorText(reason, "Die Unterlage konnte nicht gelesen werden.")); })
      .finally(() => { if (current) { setBusy(""); box.current?.scrollIntoView({ block: "start" }); box.current?.focus({ preventScroll: true }); } });
    apiRequest<Provider[]>("/providers").then(async (list) => {
      const usable = list.filter((row) => row.connected && ["claude_code", "codex"].includes(row.id));
      const reader = usable.find((row) => row.reads_documents);
      if (!current) return;
      setProviders(usable); setProvider((reader ?? usable[0])?.id ?? "");
      await local;
      if (current && fresh && reader) await readWithAi(reader.id, "ai-auto", {});
    }).catch(() => { /* Die Erkennung ohne KI genügt. */ });
    return () => { current = false; reading.current += 1; };
  }, [itemId, fresh, show, readWithAi]);

  function change(list: Lists, index: number, patch: Partial<Row>) {
    setRows((current) => ({ ...current, [list]: current[list].map((row, position) => position === index ? { ...row, ...patch } : row) }));
  }

  async function openPreview() {
    setError(""); setConfirmed(false);
    try { setPreview(await apiRequest(`/profile-import/${itemId}/ai-preview`)); }
    catch (reason) { setError(errorText(reason, "Die Vorschau konnte nicht geladen werden.")); }
  }

  async function apply() {
    setBusy("apply"); setError("");
    const pick = (list: Lists) => rows[list].filter((row) => row.use && (row.title.trim() || row.employer.trim()))
      .map((row) => ({ title: row.title.trim(), employer: row.employer.trim(), period: row.period.trim() }));
    try {
      const result = await apiRequest<{ changed: boolean }>(`/profile-import/${itemId}/apply`, post({
        full_name: name.trim(), work_history: pick("work_history"), education: pick("education"), skills: words(skills), languages: words(languages),
      }));
      setDone(result.changed ? "Ins Karriereprofil übernommen. Klicke im KI-Chat noch auf «Geprüft, mitsenden», dann nutzt die Stellensuche die neuen Angaben."
        : "Alles davon steht schon in deinem Karriereprofil.");
      onApplied();
    } catch (reason) { setError(errorText(reason, "Übernehmen fehlgeschlagen.")); }
    finally { setBusy(""); }
  }

  const automatic = Boolean(providers.find((row) => row.id === provider)?.reads_documents);
  const nothing = !rows.work_history.length && !rows.education.length && !skills && !languages && !name;

  return <section ref={box} tabIndex={-1} className="provider-setting-card import-card" aria-label="Angaben ins Profil übernehmen">
    <div className="import-head"><div><span className="eyebrow">INS PROFIL ÜBERNEHMEN</span><h2 translate="no">{title}</h2></div>
      <button type="button" className="secondary-button" onClick={onClose}><X size={14}/> Schliessen</button></div>
    {busy === "load" ? <p className="provider-storage"><LoaderCircle className="spin" size={14}/> Unterlage wird gelesen …</p>
      : busy === "ai" && !preview ? <div role="status"><p className="provider-storage"><LoaderCircle className="spin" size={14}/> Deine KI liest die Unterlage …</p>
        <div className="provider-actions"><button type="button" className="secondary-button" onClick={() => { reading.current += 1; setBusy(""); }}>Nicht warten, Ergebnis ohne KI zeigen</button></div></div>
      : done ? <p className="status-success" role="status">{done}</p> : <>
      <p>{nothing ? "Ohne KI liess sich hier nichts sicher erkennen. Lass die Unterlage von deiner KI lesen oder trag die Stationen selbst ein."
        : "Das wurde erkannt. Korrigiere, was nicht stimmt, und nimm das Häkchen weg, wo etwas nicht ins Profil soll."}</p>
      {note && <p className="status-success" role="status">{note}</p>}
      {name && <label className="provider-key-label">Dein Name<input value={name} onChange={(event) => setName(event.target.value)}/></label>}
      {(["work_history", "education"] as Lists[]).map((list) => <fieldset key={list} className="import-list">
        <legend>{TITLES[list]}</legend>
        {rows[list].map((row, index) => <div key={index} className={row.use ? "import-row" : "import-row off"}>
          <input type="checkbox" checked={row.use} onChange={(event) => change(list, index, { use: event.target.checked })} aria-label={t("Übernehmen") + ": " + (row.title || row.employer)}/>
          <input value={row.title} onChange={(event) => change(list, index, { title: event.target.value })} aria-label={list === "education" ? "Abschluss" : "Rolle"} placeholder={list === "education" ? "Abschluss" : "Rolle"}/>
          <input value={row.employer} onChange={(event) => change(list, index, { employer: event.target.value })} aria-label={list === "education" ? "Schule" : "Arbeitgeber"} placeholder={list === "education" ? "Schule" : "Arbeitgeber"}/>
          <input value={row.period} onChange={(event) => change(list, index, { period: event.target.value })} aria-label="Zeitraum" placeholder="Zeitraum"/>
          {row.known && <small>Steht schon im Profil</small>}
        </div>)}
        <button type="button" className="secondary-button" onClick={() => setRows((current) => ({ ...current, [list]: [...current[list], { title: "", employer: "", period: "", known: false, use: true }] }))}><Plus size={14}/> Zeile hinzufügen</button>
      </fieldset>)}
      <label className="provider-key-label">Neue Kompetenzen <span className="field-hint">Mit Komma trennen</span><textarea rows={2} value={skills} onChange={(event) => setSkills(event.target.value)}/></label>
      <label className="provider-key-label">Neue Sprachen <span className="field-hint">Mit Komma trennen</span><input value={languages} onChange={(event) => setLanguages(event.target.value)}/></label>
      <div className="provider-actions">
        <button type="button" className="primary-button" disabled={Boolean(busy)} onClick={() => void apply()}><UserCheck size={15}/> {busy === "apply" ? "Übernehme …" : "Geprüft, ins Profil übernehmen"}</button>
        {provider && !preview && <button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={() => void (automatic ? readWithAi(provider, "ai-auto", {}) : openPreview())}><Sparkles size={14}/> {note ? "Nochmals mit KI lesen" : "Stimmt nicht? Mit KI lesen"}</button>}
      </div>
      {preview && <div className="import-ai">
        <h3>Diesen Text liest die KI</h3>
        <p className="provider-storage">Name, Adresse und Kontaktdaten wurden lokal entfernt, soweit erkannt. Bitte prüfe den Text. Dein Profil geht nicht mit.</p>
        <pre translate="no">{preview.text}</pre>
        {providers.length > 1 && <label className="provider-key-label">KI<select value={provider} onChange={(event) => setProvider(event.target.value)}>{providers.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>}
        <label className="import-confirm"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)}/> Ich habe den Text geprüft und möchte ihn einmalig senden.</label>
        <div className="provider-actions"><button type="button" className="primary-button" disabled={!confirmed || Boolean(busy)} onClick={() => void readWithAi(provider, "ai", { digest: preview.digest, confirmed_by_user: true })}>{busy === "ai" ? <><LoaderCircle className="spin" size={14}/> Die KI liest …</> : "Mit KI lesen"}</button>
          <button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={() => setPreview(null)}>Abbrechen</button></div>
      </div>}
    </>}
    {error && <p className="status-error" role="alert">{error}</p>}
  </section>;
}
