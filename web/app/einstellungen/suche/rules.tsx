"use client";
import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { apiRequest } from "../../../lib/api";
import { t } from "../../../lib/i18n";
import { errorText, json } from "../../dashboard/types";

type Rule = { rule_key: string; title: string; instructions: string; enabled: boolean };
type Member = { role_key: string; name: string; perspective: string; instructions: string; enabled: boolean; sort_order: number };
type Field = { key: string; label: string; long?: boolean; placeholder?: string };
type Values = Record<string, string>;
const RULE_FIELDS: Field[] = [{ key: "title", label: "Name der Regel", placeholder: "z. B. Pensum" }, { key: "instructions", label: "Was gilt immer?", long: true, placeholder: "z. B. Zeig mir nur Stellen ab 80 Prozent." }];
const MEMBER_FIELDS: Field[] = [{ key: "name", label: "Rolle" }, { key: "perspective", label: "Blickwinkel" }, { key: "instructions", label: "Auftrag", long: true }];
const isOwn = (rule: Rule) => rule.rule_key.startsWith("custom_");

function EntryForm({ fields, start, busy, onSave, onCancel }: { fields: Field[]; start: Values; busy: boolean; onSave: (values: Values) => void; onCancel: () => void }) {
  const [values, setValues] = useState(start);
  return <form className="rule-form" onSubmit={(event) => { event.preventDefault(); onSave(values); }}>
    {fields.map((field, index) => <label key={field.key}>{field.label}{field.long
      ? <textarea required rows={4} value={values[field.key]} onChange={(event) => setValues({ ...values, [field.key]: event.target.value })} placeholder={field.placeholder}/>
      : <input required autoFocus={index === 0} maxLength={200} value={values[field.key]} onChange={(event) => setValues({ ...values, [field.key]: event.target.value })} placeholder={field.placeholder}/>}</label>)}
    <div className="button-row"><button className="dash-primary" disabled={busy}>Speichern</button><button type="button" className="dash-secondary" onClick={onCancel}>Abbrechen</button></div>
  </form>;
}

function Entry({ fields, row, busy, onSave, onDelete }: { fields: Field[]; row: Rule | Member; busy: boolean; onSave: (patch: Record<string, unknown>) => Promise<boolean>; onDelete?: () => void }) {
  const [editing, setEditing] = useState(false);
  const raw = row as unknown as Values;
  // Vorlagen erscheinen in der gewählten Sprache; unverändert bleiben sie gespeichert, wie sie sind.
  const shown = Object.fromEntries(fields.map(({ key }) => [key, t(raw[key])]));
  const title = shown[fields[0].key];
  if (editing) return <li><EntryForm fields={fields} start={shown} busy={busy} onCancel={() => setEditing(false)}
    onSave={(values) => void onSave(Object.fromEntries(fields.map(({ key }) => [key, values[key] === shown[key] ? raw[key] : values[key]]))).then((ok) => { if (ok) setEditing(false); })}/></li>;
  return <li>
    <label className="rule-switch"><input type="checkbox" checked={row.enabled} disabled={busy} onChange={(event) => void onSave({ enabled: event.target.checked })}/> <strong>{title}</strong></label>
    <p>{shown.instructions}</p>
    <div className="button-row"><button type="button" className="dash-secondary" aria-label={`«${title}» ändern`} onClick={() => setEditing(true)}>Ändern</button>
      {onDelete && <button type="button" className="dash-secondary" disabled={busy} aria-label={`«${title}» löschen`} onClick={() => { if (window.confirm(t(`Regel «${title}» löschen?`))) onDelete(); }}>Löschen</button>}</div>
  </li>;
}

/** Eigene Regeln zuerst; mitgelieferte Regeln und das Gremium bleiben eingeklappt. */
export default function Rules() {
  const [rules, setRules] = useState<Rule[]>([]);
  const [committee, setCommittee] = useState<Member[]>([]);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const state = await apiRequest<{ rules: Rule[]; committee: Member[] }>("/master-knowledge");
    setRules(state.rules); setCommittee(state.committee);
  }, []);
  useEffect(() => { load().catch((reason: unknown) => setError(errorText(reason, "Die Regeln konnten nicht geladen werden."))); }, [load]);

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true); setError(""); setMessage("");
    try { await action(); await load(); setMessage(done); return true; }
    catch (reason) { setError(errorText(reason, "Das hat nicht geklappt.")); return false; }
    finally { setBusy(false); }
  }
  const saved = "Gespeichert. Gilt ab der nächsten Anfrage.";
  const ruleEntry = (rule: Rule) => <Entry key={rule.rule_key} fields={RULE_FIELDS} row={rule} busy={busy}
    onSave={(patch) => run(() => apiRequest(`/master-knowledge/rules/${rule.rule_key}`, json("PUT", { title: rule.title, instructions: rule.instructions, enabled: rule.enabled, ...patch })), saved)}
    onDelete={isOwn(rule) ? () => void run(() => apiRequest(`/master-knowledge/rules/${rule.rule_key}`, { method: "DELETE" }), "Regel gelöscht.") : undefined}/>;
  const own = rules.filter(isOwn);

  return <section className="dash-card rules" aria-labelledby="rules-title">
    <h2 id="rules-title">Was immer gilt</h2>
    <p className="dash-muted">Kurze Regeln für Chat, Stellensuche und Lebenslauf. Ohne Häkchen gilt eine Regel nicht.</p>
    {own.length > 0 && <ul className="rule-list">{own.map(ruleEntry)}</ul>}
    {adding ? <EntryForm fields={RULE_FIELDS} start={{ title: "", instructions: "" }} busy={busy} onCancel={() => setAdding(false)}
      onSave={(values) => void run(() => apiRequest("/master-knowledge/rules", json("POST", values)), saved).then((ok) => { if (ok) setAdding(false); })}/>
      : <div className="button-row"><button type="button" className="dash-secondary" onClick={() => setAdding(true)}><Plus size={16}/> Regel ergänzen</button></div>}
    {message && <p className="dash-notice" role="status">{message}</p>}{error && <p className="dash-error" role="alert">{error}</p>}
    <details><summary>Mitgelieferte Regeln</summary><ul className="rule-list">{rules.filter((rule) => !isOwn(rule)).map(ruleEntry)}</ul></details>
    <details><summary>KI-Gremium</summary>
      <p className="dash-muted">Simulierte fachliche Blickwinkel, keine echten Personen. Im Chat gehen vier Standardrollen mit: Senior Recruiter, Berufspsychologie, Karrierestrategie und Qualitätssicherung. Rollen, die du änderst, gehen immer mit.</p>
      <ul className="rule-list">{committee.map((member) => <Entry key={member.role_key} fields={MEMBER_FIELDS} row={member} busy={busy}
        onSave={(patch) => run(() => apiRequest(`/master-knowledge/committee/${member.role_key}`, json("PUT", { ...member, ...patch })), saved)}/>)}</ul></details>
  </section>;
}
