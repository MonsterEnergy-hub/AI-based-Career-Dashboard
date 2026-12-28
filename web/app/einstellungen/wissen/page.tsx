"use client";

import { ChangeEvent, ReactNode, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, FileUp, Globe, Save, ShieldCheck, Trash2, UserCheck } from "lucide-react";
import { apiRequest } from "../../../lib/api";
import { t } from "../../../lib/i18n";
import ProfileImport from "./profile-import";
import DocumentsChoice, { saveDocumentsChoice } from "../../documents-choice";

type Finding = { category: string; placeholder: string; start: number; end: number };
type KnowledgeItem = {
  id: string; title: string; source_type: string; original_filename?: string | null;
  original_content: string; ai_safe_content: string; findings: Finding[];
  tags: string[]; reviewed_for_ai: boolean; active: boolean;
};
type CommitteeMember = { role_key: string; name: string; perspective: string; instructions: string; enabled: boolean; sort_order: number };
type MasterRule = { rule_key: string; title: string; instructions: string; enabled: boolean };
type State = { items: KnowledgeItem[]; committee: CommitteeMember[]; rules: MasterRule[]; profile_reviewed_for_ai: boolean };

const SOURCE_TYPES: Record<string, string> = {
  employment_reference: "Arbeitszeugnis", cv: "Lebenslauf", certificate: "Zertifikat / Weiterbildung", project: "Projekt / Leistung",
  ikigai: "Ikigai / Motivation", website: "Eigene Website", manual: "Eigene Notiz",
};
/** Diese Unterlagen enthalten meist Stationen; ihr Vorschlag fürs Profil öffnet sich von selbst. */
const WITH_STATIONS = ["cv", "employment_reference", "certificate", "website"];

function highlightedText(content: string, findings: Finding[]) {
  const ordered = [...findings].sort((a, b) => a.start - b.start);
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const finding of ordered) {
    if (finding.start < cursor || finding.end > content.length) continue;
    if (finding.start > cursor) parts.push(content.slice(cursor, finding.start));
    parts.push(<mark key={finding.start} title={finding.category}>{content.slice(finding.start, finding.end)}</mark>);
    cursor = finding.end;
  }
  if (cursor < content.length) parts.push(content.slice(cursor));
  return parts;
}

type Reader = { id: string; name: string; connected: boolean; reads_documents?: boolean };

export default function MasterKnowledgePage() {
  const [data, setData] = useState<State>({ items: [], committee: [], rules: [], profile_reviewed_for_ai: false });
  const [link, setLink] = useState("");
  const [importing, setImporting] = useState<{ id: string; title: string; fresh: boolean; run: number } | null>(null);
  const [readers, setReaders] = useState<Reader[]>([]);
  const [content, setContent] = useState("");
  const [privateValues, setPrivateValues] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Jeder Klick liest neu, auch bei derselben Unterlage.
  const startImport = (item: KnowledgeItem, fresh: boolean) => setImporting((current) => ({ id: item.id, title: item.title, fresh, run: (current?.run ?? 0) + 1 }));

  async function refresh() {
    const result = await apiRequest<State>("/master-knowledge");
    // Unveränderte Vorlagen erscheinen auch in den Eingabefeldern in der gewählten Sprache.
    setData({ ...result,
      committee: result.committee.map((row) => ({ ...row, name: t(row.name), perspective: t(row.perspective), instructions: t(row.instructions) })),
      rules: result.rules.map((row) => ({ ...row, title: t(row.title), instructions: t(row.instructions) })) });
  }
  useEffect(() => { void refresh().catch((e) => setError(e instanceof Error ? e.message : "Wissensbasis konnte nicht geladen werden.")); }, []);

  const automatic = readers.some((reader) => reader.reads_documents);
  useEffect(() => {
    void apiRequest<Reader[]>("/providers").then((list) => setReaders(list.filter((row) => row.connected && ["claude_code", "codex"].includes(row.id))))
      .catch(() => { /* Ohne KI liest CareerOS selbst. */ });
  }, []);

  async function chooseDocuments(id: string, auto: boolean) {
    const show = (value: boolean) => setReaders((current) => current.map((row) => row.id === id ? { ...row, reads_documents: value } : row));
    show(auto); setBusy("documents"); setError("");
    try { await saveDocumentsChoice(id, auto); }
    catch (e) { show(!auto); setError(e instanceof Error ? e.message : "Speichern fehlgeschlagen."); }
    finally { setBusy(""); }
  }

  async function reviewProfile() {
    setBusy("profile"); setError(""); setMessage("");
    try {
      await apiRequest("/master-knowledge/profile/review", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmed_by_user: true }),
      });
      await refresh(); setMessage("Karriereprofil für den bereinigten KI-Kontext freigegeben.");
    } catch (e) { setError(e instanceof Error ? e.message : "Profilprüfung fehlgeschlagen."); }
    finally { setBusy(""); }
  }

  async function addText() {
    setBusy("add"); setError(""); setMessage("");
    try {
      const item = await apiRequest<KnowledgeItem>("/master-knowledge/items", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content,
          private_values: privateValues.trim() ? { private: privateValues.split("\n").map((v) => v.trim()).filter(Boolean) } : {},
        }),
      });
      setContent(""); setPrivateValues("");
      await refresh(); setMessage("Text gespeichert.");
      if (WITH_STATIONS.includes(item.source_type)) startImport(item, true);
    } catch (e) { setError(e instanceof Error ? e.message : "Speichern fehlgeschlagen."); }
    finally { setBusy(""); }
  }

  async function uploadFile(file: File) {
    setBusy("upload"); setError(""); setMessage("");
    try {
      const form = new FormData();
      form.append("private_values", JSON.stringify(privateValues.trim() ? { private: privateValues.split("\n").map((v) => v.trim()).filter(Boolean) } : {}));
      form.append("file", file);
      const item = await apiRequest<KnowledgeItem>("/master-knowledge/items/upload", { method: "POST", body: form }, { timeoutMs: 60_000 });
      setPrivateValues("");
      await refresh(); setMessage("Datei gespeichert.");
      if (WITH_STATIONS.includes(item.source_type)) startImport(item, true);
    } catch (e) { setError(e instanceof Error ? e.message : "Dokumentimport fehlgeschlagen."); }
    finally { setBusy(""); }
  }

  async function openLink() {
    setBusy("link"); setError(""); setMessage("");
    try {
      const item = await apiRequest<KnowledgeItem>("/profile-import/link", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: link.trim() }),
      }, { timeoutMs: 140_000 });
      setLink(""); await refresh(); setMessage("Seite gelesen und lokal gespeichert."); startImport(item, true);
    } catch (e) { setError(e instanceof Error ? e.message : "Die Seite konnte nicht gelesen werden."); }
    finally { setBusy(""); }
  }

  async function review(item: KnowledgeItem) {
    setBusy(item.id); setError(""); setMessage("");
    try {
      await apiRequest(`/master-knowledge/items/${item.id}/review`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmed_by_user: true }),
      });
      await refresh(); setMessage("Eintrag für die Verwendung in KI-Kontexten freigegeben.");
    } catch (e) { setError(e instanceof Error ? e.message : "Freigabe fehlgeschlagen."); }
    finally { setBusy(""); }
  }

  async function toggle(item: KnowledgeItem) {
    setBusy(item.id);
    try {
      await apiRequest(`/master-knowledge/items/${item.id}/active`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !item.active }),
      });
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Status konnte nicht geändert werden."); }
    finally { setBusy(""); }
  }

  async function remove(item: KnowledgeItem) {
    if (!window.confirm(t(`„${item.title}“ wirklich löschen?`))) return;
    setBusy(item.id);
    try {
      await apiRequest(`/master-knowledge/items/${item.id}`, { method: "DELETE" });
      await refresh(); setMessage("Wissenseintrag gelöscht.");
    } catch (e) { setError(e instanceof Error ? e.message : "Löschen fehlgeschlagen."); }
    finally { setBusy(""); }
  }

  async function saveCommittee(member: CommitteeMember) {
    setBusy(member.role_key); setError(""); setMessage("");
    try {
      await apiRequest(`/master-knowledge/committee/${member.role_key}`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(member),
      });
      await refresh(); setMessage(`Gremiumsrolle „${member.name}“ gespeichert.`);
    } catch (e) { setError(e instanceof Error ? e.message : "Gremium konnte nicht gespeichert werden."); }
    finally { setBusy(""); }
  }

  async function saveRule(rule: MasterRule) {
    setBusy(rule.rule_key); setError(""); setMessage("");
    try {
      await apiRequest(`/master-knowledge/rules/${rule.rule_key}`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(rule),
      });
      await refresh(); setMessage(`Master-Regel „${rule.title}“ gespeichert.`);
    } catch (e) { setError(e instanceof Error ? e.message : "Regel konnte nicht gespeichert werden."); }
    finally { setBusy(""); }
  }

  function updateMember(index: number, patch: Partial<CommitteeMember>) {
    setData((current) => ({ ...current, committee: current.committee.map((m, i) => i === index ? { ...m, ...patch } : m) }));
  }
  function updateRule(index: number, patch: Partial<MasterRule>) {
    setData((current) => ({ ...current, rules: current.rules.map((r, i) => i === index ? { ...r, ...patch } : r) }));
  }

  return <main className="profile-page">
    <Link href="/einstellungen" className="back-link"><ArrowLeft size={16}/> Zurück zu Einstellungen</Link>
    <div className="profile-intro"><h1>Deine Unterlagen</h1><p>Datei wählen oder Link eingeben, Vorschlag prüfen, fertig.</p></div>

    <section className="provider-setting-card">
      <h2>Lebenslauf, Zeugnis oder Website hinzufügen</h2>
      {readers.map((reader) => <div key={reader.id}>{readers.length > 1 && <h3 translate="no">{reader.name}</h3>}
        <DocumentsChoice provider={reader.id} auto={Boolean(reader.reads_documents)} disabled={Boolean(busy)} onChange={(auto) => void chooseDocuments(reader.id, auto)}/></div>)}
      <label className="provider-key-label">Datei auswählen <span className="field-hint">{automatic ? "PDF, Word oder TXT. Deine KI liest sie sofort und du siehst unten, was sie gefunden hat." : "PDF, Word oder TXT. CareerOS liest sie sofort und zeigt dir unten, was es erkannt hat."}</span><input id="master-knowledge-file" type="file" disabled={Boolean(busy)} accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" onChange={(e: ChangeEvent<HTMLInputElement>) => { const next = e.target.files?.[0]; e.target.value = ""; if (next) void uploadFile(next); }}/></label>
      {busy === "upload" && <p className="provider-storage" role="status">Datei wird gelesen …</p>}
      <label className="provider-key-label" htmlFor="import-link">Eigene Website oder LinkedIn <span className="field-hint">CareerOS öffnet die Seite einmal, wenn du auf «Seite lesen» klickst, und zeigt dir unten, was es erkannt hat. Bei LinkedIn geht das nicht direkt: Öffne dort dein Profil, wähle «Mehr» und «Als PDF speichern» und lade die Datei oben als Lebenslauf hoch.</span></label>
      <div className="import-link"><input id="import-link" type="url" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && link.trim().length > 3 && !busy) void openLink(); }} placeholder="https://meine-seite.ch/lebenslauf"/><button type="button" className="secondary-button" disabled={link.trim().length < 4 || Boolean(busy)} onClick={() => void openLink()}><Globe size={14}/> {busy === "link" ? "Lese …" : "Seite lesen"}</button></div>
      <details className="import-options"><summary>Text einfügen statt hochladen</summary>
        <label className="provider-key-label">Textinhalt<textarea className="paste-editor" rows={8} value={content} onChange={(e) => setContent(e.target.value)} placeholder="Hier klicken und mit Strg+V (Windows) oder ⌘+V (Mac) einfügen …"/></label>
        <div className="provider-actions"><button type="button" className="primary-button" disabled={!content.trim() || Boolean(busy)} onClick={() => void addText()}><FileUp size={15}/>{busy === "add" ? "Speichere…" : "Text hinzufügen"}</button></div>
      </details>
      <details className="import-options"><summary>Etwas Bestimmtes vor der KI verbergen</summary>
      <label className="provider-key-label">Weitere private Angaben, die lokal entfernt werden sollen <span className="field-hint">Eine Angabe pro Zeile, z. B. eine private E-Mail oder eine zusätzliche Namensvariante. Diese Werte werden nicht an KI-Anbieter gesendet.</span><textarea rows={3} value={privateValues} onChange={(e) => setPrivateValues(e.target.value)} placeholder={"private.email@example.com\nPersönliche Adresse"}/></label>
      </details>
      {message && <p className="status-success" role="status">{message}</p>}
      {error && <p className="status-error" role="alert">{error}</p>}
      <p className="provider-storage"><ShieldCheck size={14}/> {automatic ? "Die Originaldatei bleibt auf deinem Gerät. Neue Unterlagen liest deine KI sofort in der bereinigten Fassung. Für Bewerbungen gilt weiterhin nur, was du unten freigibst." : "Die Originaldatei und der Originaltext bleiben auf deinem Gerät. Die KI erhält später ausschliesslich freigegebene, bereinigte Inhalte."}</p>
    </section>

    {importing && <ProfileImport key={importing.run} itemId={importing.id} title={importing.title} fresh={importing.fresh} onClose={() => setImporting(null)} onApplied={() => void refresh()}/>}

    <section className="provider-setting-card" style={{ marginTop: 22 }}>
      <h2>Gespeicherte Unterlagen</h2>
      {data.items.length === 0 && <p className="provider-storage">Noch keine Unterlagen hinzugefügt.</p>}
      {data.items.map((item) => <article key={item.id} className="document-row">
        <div className="document-head"><div><h3 translate="no">{item.title}</h3><p className="provider-storage">{SOURCE_TYPES[item.source_type] || item.source_type}</p></div><span className={item.reviewed_for_ai ? "provider-state connected" : "provider-state"}>{item.reviewed_for_ai ? "Für Bewerbungen freigegeben" : "Nicht für Bewerbungen freigegeben"}</span></div>
        <div className="provider-actions"><button className="secondary-button" disabled={Boolean(busy)} onClick={() => startImport(item, false)}><UserCheck size={14}/> Ins Profil übernehmen</button><button className="secondary-button" disabled={Boolean(busy)} onClick={() => void remove(item)}><Trash2 size={14}/> Löschen</button></div>
        <details className="import-options"><summary>Text prüfen und für Bewerbungen freigeben</summary>
          <h4>Diesen Text darf die KI für Bewerbungen lesen</h4><pre translate="no">{item.ai_safe_content}</pre>
          <h4>Original, gelb: mögliche persönliche Angaben</h4><pre translate="no">{highlightedText(item.original_content, item.findings)}</pre>
          <div className="provider-actions"><button className="primary-button" disabled={Boolean(busy) || item.reviewed_for_ai} onClick={() => void review(item)}><CheckCircle2 size={15}/>{busy === item.id ? "Prüfe…" : "Geprüft, für Bewerbungen freigeben"}</button><button className="secondary-button" disabled={Boolean(busy)} onClick={() => void toggle(item)}>{item.active ? "Für Bewerbungen deaktivieren" : "Für Bewerbungen aktivieren"}</button></div>
        </details>
      </article>)}
    </section>

    <details className="advanced-knowledge"><summary>Erweitert: Profilfreigabe, KI-Gremium und Regeln</summary>
    <section className="provider-setting-card" style={{ marginBottom: 22 }}>
      <div className="profile-intro"><span className="eyebrow">MASTERPROFIL</span><h2>Karriereprofil prüfen</h2><p>Das Profil fliesst erst nach deiner ausdrücklichen Freigabe in KI-Kontexte ein. Prüfe zuerst deine Angaben im Karriereprofil auf private Kontaktdaten oder andere vertrauliche Informationen. Name und genaue Strassenadresse werden lokal gehalten bzw. redigiert; deine bevorzugte Arbeitsregion darf als berufliche Präferenz erhalten bleiben.</p></div>
      <div className="provider-actions"><Link className="secondary-button" href="/profil">Karriereprofil öffnen</Link><button className="primary-button" disabled={Boolean(busy) || data.profile_reviewed_for_ai} onClick={() => void reviewProfile()}><ShieldCheck size={15}/>{busy === "profile" ? "Prüfe…" : data.profile_reviewed_for_ai ? "Profil freigegeben" : "Profil geprüft und für KI freigeben"}</button></div>
      <p className="provider-storage">{data.profile_reviewed_for_ai ? "Freigegeben. Änderungen am Karriereprofil setzen diese Freigabe automatisch zurück." : "Noch nicht freigegeben. Solange bleibt das Karriereprofil aus jedem KI-Kontext ausgeschlossen."}</p>
    </section>
    <section className="provider-setting-card" style={{ marginTop: 22 }}>
      <div className="profile-intro"><span className="eyebrow">EXPERTENGREMIUM</span><h2>Mitglieder und Perspektiven</h2><p>Diese Rollen sind simulierte fachliche Perspektiven, keine tatsächlichen Personen. Du kannst Rollen, Aufgaben und Aktivierung ändern.</p><p>Im Chat gehen nur vier Standardrollen mit: Senior Recruiter, Berufspsychologie, Karrierestrategie und Qualitätssicherung. Rollen, die du änderst, gehen immer mit.</p></div>
      {data.committee.map((member, index) => <article key={member.role_key} style={{ borderTop: "1px solid var(--border, #ddd)", paddingTop: 16, marginTop: 16 }}>
        <label className="provider-key-label">Rollenname<input value={member.name} onChange={(e) => updateMember(index, { name: e.target.value })}/></label>
        <label className="provider-key-label">Perspektive<input value={member.perspective} onChange={(e) => updateMember(index, { perspective: e.target.value })}/></label>
        <label className="provider-key-label">Verborgene Arbeitsanweisung<textarea rows={4} value={member.instructions} onChange={(e) => updateMember(index, { instructions: e.target.value })}/></label>
        <label style={{ display: "flex", alignItems: "center", gap: 8, margin: "10px 0" }}><input type="checkbox" checked={member.enabled} onChange={(e) => updateMember(index, { enabled: e.target.checked })}/> Rolle im Gremium aktiv</label>
        <button className="secondary-button" disabled={Boolean(busy)} onClick={() => void saveCommittee(member)}><Save size={14}/> Rolle speichern</button>
      </article>)}
    </section>

    <section className="provider-setting-card" style={{ marginTop: 22 }}>
      <div className="profile-intro"><span className="eyebrow">MASTER-PROMPTS</span><h2>Verborgene Master-Regeln</h2><p>Diese Regeln steuern die spätere Analyse und Bewerbungserstellung. Änderungen werden lokal gespeichert.</p></div>
      {data.rules.map((rule, index) => <article key={rule.rule_key} style={{ borderTop: "1px solid var(--border, #ddd)", paddingTop: 16, marginTop: 16 }}>
        <label className="provider-key-label">Regelname<input value={rule.title} onChange={(e) => updateRule(index, { title: e.target.value })}/></label>
        <label className="provider-key-label">Arbeitsanweisung<textarea rows={5} value={rule.instructions} onChange={(e) => updateRule(index, { instructions: e.target.value })}/></label>
        <label style={{ display: "flex", alignItems: "center", gap: 8, margin: "10px 0" }}><input type="checkbox" checked={rule.enabled} onChange={(e) => updateRule(index, { enabled: e.target.checked })}/> Regel aktiv</label>
        <button className="secondary-button" disabled={Boolean(busy)} onClick={() => void saveRule(rule)}><Save size={14}/> Regel speichern</button>
      </article>)}
    </section>
    <p className="provider-security-note"><ShieldCheck size={16}/> Noch gibt es keine fertigen KI-Bewerbungsworkflows. Diese Wissensbasis, Regeln und Gremiumsrollen sind die verbindliche lokale Grundlage, die jeder künftige Bewerbungsworkflow verwenden muss. Für Bewerbungen werden nur freigegebene Quellen verwendet.</p>
    </details>
  </main>;
}
