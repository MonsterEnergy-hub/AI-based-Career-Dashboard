"use client";
import Info from "./info";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Copy } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { errorText, json, type Prompt } from "./types";

const KINDS = [
  { id: "search", label: "Stellensuche", hint: "Gilt für jede Suche unter «Stellen»." },
  { id: "training", label: "Weiterbildung", hint: "Gilt für jede Suche unter «Weiterbildungen», inklusive Gremium." },
  { id: "cv", label: "Lebenslauf", hint: "Gilt für «Lebenslauf anpassen», inklusive Gremium." },
  { id: "general", label: "Kopiervorlage", hint: "Komplett mit Profil, zum Einfügen in eine andere KI." },
] as const;
type Kind = typeof KINDS[number]["id"];

export default function PromptPanel({ withTemplate = false }: { withTemplate?: boolean }) {
  const [kind, setKind] = useState<Kind>("search");
  const [prompts, setPrompts] = useState<Prompt[]>([]);
  const [defaults, setDefaults] = useState<Record<string, string>>({});
  const [activeId, setActiveId] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const template = defaults[kind] ?? "";
  const own = prompts.filter((item) => item.platform === kind);
  const newest = own[0];
  const changed = Boolean(text.trim()) && text !== (newest?.prompt_text ?? template);

  function show(prompt: Prompt | undefined, fallback = "") { setActiveId(prompt?.id ?? ""); setText(prompt?.prompt_text ?? fallback); }
  function openKind(next: Kind) {
    setKind(next); setMessage(""); setError("");
    show(prompts.find((item) => item.platform === next), defaults[next]);
  }
  useEffect(() => {
    Promise.all([apiRequest<Prompt[]>("/search-prompts"), apiRequest<Record<string, string>>("/search-prompts/defaults")]).then(([rows, templates]) => {
      setPrompts(rows); setDefaults(templates); show(rows.find((row) => row.platform === "search"), templates.search);
    }).catch((reason: unknown) => setError(errorText(reason, "Master-Prompt konnte nicht geladen werden.")));
  }, []);

  async function run(action: () => Promise<string>) {
    setBusy(true); setError(""); setMessage("");
    try { setMessage(await action()); } catch (reason) { setError(errorText(reason, "Das hat nicht geklappt.")); } finally { setBusy(false); }
  }
  const store = (prompt: Prompt) => { setPrompts((current) => [prompt, ...current]); show(prompt); };
  const generate = () => run(async () => {
    const [fresh] = await apiRequest<Prompt[]>("/search-prompts/generate", json("POST", { platforms: ["general"] }), { timeoutMs: 30_000 });
    store(fresh); return "Aus deinem aktuellen Profil und deinen Regeln erstellt.";
  });
  const save = () => run(async () => {
    store(await apiRequest<Prompt>("/search-prompts", json("POST", { platform: kind, prompt_text: text })));
    return kind === "general" ? "Als neue Version gespeichert." : "Gespeichert. Gilt ab der nächsten Anfrage.";
  });
  const copy = () => run(async () => { try { await navigator.clipboard.writeText(text); return "Kopiert."; } catch { throw new Error("Kopieren nicht möglich. Markiere den Text von Hand."); } });

  return <section className="dash-card prompt" id="master-prompt" aria-labelledby="prompt-title">
    <header className="chat-head"><Info topic="prompt" id="prompt-title"/>
      {own.length > 0 && <select aria-label="Version" value={activeId} onChange={(event) => show(own.find((item) => item.id === event.target.value), template)}>{own.map((item) => <option key={item.id} value={item.id}>Version {item.version}</option>)}{template && <option value="">Vorlage</option>}</select>}
    </header>
    <div className="segmented prompt-kinds" role="group" aria-label="Welcher Master-Prompt">{KINDS.filter((item) => item.id !== "general" || withTemplate).map((item) => <button key={item.id} type="button" aria-pressed={kind === item.id} onClick={() => openKind(item.id)}>{item.label}</button>)}</div>
    <p className="dash-muted">{KINDS.find((item) => item.id === kind)?.hint}{!withTemplate && <> <Link href="/einstellungen/suche">Alle Suchregeln</Link></>}</p>
    <textarea id="master-prompt-text" className="prompt-text" aria-label="Master-Prompt bearbeiten" value={text} onChange={(event) => { setText(event.target.value); setMessage(""); }} placeholder="Noch keine Kopiervorlage. Erstelle sie aus deinem Profil oder schreib deine eigene."/>
    <div className="button-row">
      {changed && <button type="button" className="dash-primary" disabled={busy || text.trim().length < 20} onClick={() => void save()}>{activeId === newest?.id || !newest ? "Änderung speichern" : "Diese Fassung verwenden"}</button>}
      <button type="button" className={changed ? "dash-secondary" : "dash-primary"} disabled={!text.trim() || busy} onClick={() => void copy()}>{message === "Kopiert." ? <Check size={16}/> : <Copy size={16}/>} Kopieren</button>
      {kind === "general" && <button type="button" className="dash-secondary" disabled={busy} onClick={() => void generate()}>{own.length ? "Neu erstellen" : "Erstellen"}</button>}
    </div>
    {message && <p className="dash-notice" role="status">{message}</p>}{error && <p className="dash-error" role="alert">{error}</p>}
  </section>;
}
