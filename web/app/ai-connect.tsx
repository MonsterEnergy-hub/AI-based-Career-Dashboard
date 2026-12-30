"use client";

import { useState } from "react";
import { CheckCircle2, LoaderCircle, Plug } from "lucide-react";
import { apiRequest } from "../lib/api";
import DocumentsChoice, { saveDocumentsChoice } from "./documents-choice";

export type AiChoice = "claude_code" | "codex" | "gemini";
type Result = { success: boolean; message: string };

const CHOICES: { id: AiChoice; name: string; use: string; permission: string; setup?: string }[] = [
  { id: "claude_code", name: "Claude", use: "Für alles. Mit deinem Claude-Abo.",
    permission: "CareerOS darf dein Claude-Abo über Claude Code verwenden. Es entstehen keine API-Kosten.",
    setup: "Noch nicht eingerichtet? Installiere Claude Code, führe im Terminal «claude auth login» aus und klicke dann nochmals auf «Ja, verbinden»." },
  { id: "codex", name: "ChatGPT", use: "Für Chat und Stellensuche. Mit deinem ChatGPT-Abo.",
    permission: "CareerOS darf dein ChatGPT-Abo über Codex verwenden. Es entstehen keine API-Kosten.",
    setup: "Noch nicht eingerichtet? Installiere Codex CLI, führe im Terminal «codex login» aus und klicke dann nochmals auf «Ja, verbinden»." },
  { id: "gemini", name: "Gemini", use: "Für Chat, Auswertung und Lebenslauf, nicht für die Stellensuche.",
    permission: "Gemini braucht einen eigenen API-Schlüssel von Google. Je nach Google-Konto kann die Nutzung etwas kosten. Der Schlüssel bleibt im Schlüsselbund deines Computers." },
];

/** Auswahl und ausdrückliche Erlaubnis für eine KI. Profildaten werden dabei nicht gesendet. */
export default function AiConnect({ onConnected }: { onConnected?: (id: AiChoice) => void }) {
  const [choice, setChoice] = useState<AiChoice | null>(null);
  const [key, setKey] = useState("");
  // Ohne Vorauswahl: Was die KI lesen darf, soll eine bewusste Antwort sein.
  const [auto, setAuto] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const selected = CHOICES.find((item) => item.id === choice);

  async function connect() {
    if (!selected) return;
    setBusy(true); setResult(null);
    try {
      if (selected.id === "gemini") {
        await apiRequest("/providers/gemini", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ api_key: key.trim() }) });
        setKey("");
      }
      const next = await apiRequest<Result>(`/providers/${selected.id}/consent`, { method: "PUT" }, { timeoutMs: 25_000, errorMessage: "Verbindung fehlgeschlagen." });
      if (next.success && selected.id !== "gemini") await saveDocumentsChoice(selected.id, auto === true);
      setResult(next);
      if (next.success) onConnected?.(selected.id);
    } catch (reason) {
      setResult({ success: false, message: reason instanceof Error ? reason.message : "Verbindung fehlgeschlagen." });
    } finally { setBusy(false); }
  }

  return <div className="ai-connect">
    <div className="ai-connect-choices" role="group" aria-label="KI auswählen">
      {CHOICES.map((item) => <button key={item.id} type="button" aria-pressed={choice === item.id} disabled={busy}
        onClick={() => { setChoice(item.id); setResult(null); }}><strong>{item.name}</strong><span>{item.use}</span></button>)}
    </div>
    {selected && !result?.success && <div className="ai-connect-permission">
      <p>{selected.permission} Deine Ikigai-Antworten und dein Profil gehen erst mit, wenn du sie geprüft und freigegeben hast. Du kannst die Verbindung jederzeit in den Einstellungen trennen.</p>
      {selected.id === "gemini" && <label>API-Schlüssel <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer">bei Google erstellen</a>
        <input type="password" autoComplete="off" value={key} onChange={(event) => setKey(event.target.value)} placeholder="Schlüssel hier einfügen"/></label>}
      {selected.id !== "gemini" && <DocumentsChoice provider={selected.id} auto={auto} disabled={busy} onChange={setAuto}/>}
      <button type="button" className="ai-connect-confirm" disabled={busy || (selected.id === "gemini" ? key.trim().length < 12 : auto === null)} onClick={() => void connect()}>
        {busy ? <LoaderCircle className="spin" size={15}/> : <Plug size={15}/>} {busy ? "Verbinde …" : "Ja, verbinden"}</button>
    </div>}
    <div role="status">{result && <p className={result.success ? "status-success" : "status-error"}>{result.success && <CheckCircle2 size={14}/>} {result.message}</p>}</div>
    {result && !result.success && selected?.setup && <p className="ai-connect-setup">{selected.setup}</p>}
  </div>;
}
