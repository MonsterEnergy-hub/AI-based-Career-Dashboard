"use client";
import Info from "./info";
import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUp, GraduationCap, Plus, Search, MessageCircle } from "lucide-react";
import { apiRequest } from "../../lib/api";
import JobCard from "./job-card";
import RichText from "./rich-text";
import TrainingCard from "./training-card";
import { errorText, json, type Application, type Job, type ChatStatus, type Range, type Training } from "./types";

type Line = { role: "user" | "assistant"; content: string; ids?: string[]; hidden?: string[]; trainings?: string[] };
const DEFAULT_QUERY = "Passende Stellen gemäss meinem Profil und Master-Prompt";
const DEFAULT_TRAINING_QUERY = "Passende Weiterbildungen gemäss meinem Ikigai, meinem Profil und meinen Zielstellen";
const JOBS = "Stellensuche: ";
const TRAININGS = "Weiterbildungen: ";
const APPROVAL = "careeros-profile-approval";
/** Verbindungen über ein Abo: nur sie dürfen die Stellensuche ausführen. */
const SUBSCRIPTIONS = ["claude_code", "codex"];
type Provider = { id: string; name: string; connected: boolean; message?: string };
type Context = { available: boolean; context: unknown; digest: string | null };
type Conversation = { id: string; title: string };

export default function ChatPanel({ jobs, applications, reloadJobs, onCategory, onRate, reviewKey, searchRequest, range, onStatus }: {
  jobs: Job[]; applications: Application[]; reloadJobs: () => Promise<void>; reviewKey: string; searchRequest: number; range: Range; onStatus: (status: ChatStatus) => void;
  onCategory: (job: Job, status: string) => void; onRate: (job: Job, rating: number | null) => void;
}) {
  const [mode, setMode] = useState<"chat" | "search" | "training">("chat");
  const [providers, setProviders] = useState<Provider[] | null>(null);
  const [provider, setProvider] = useState("claude_code");
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState("");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [context, setContext] = useState<Context | null>(null);
  const [approved, setApproved] = useState<string | null>(null);
  const [found, setFound] = useState<string[]>([]);
  const [trainings, setTrainings] = useState<Training[]>([]);
  const approval = useRef<HTMLDetailsElement>(null);
  const scroller = useRef<HTMLDivElement>(null);

  const selected = providers?.find((item) => item.id === provider);
  const canSearch = Boolean(selected?.connected) && SUBSCRIPTIONS.includes(provider);
  const assistant = provider === "codex" ? "ChatGPT" : "Claude";
  const subscriptions = providers?.filter((item) => SUBSCRIPTIONS.includes(item.id)) ?? [];
  const useProfile = Boolean(approved && context?.digest === approved);

  const connected = Boolean(providers?.some((item) => SUBSCRIPTIONS.includes(item.id) && item.connected));
  useEffect(() => { if (providers) onStatus({ connected, approved: useProfile }); }, [providers, connected, useProfile]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    apiRequest<Provider[]>("/providers", {}, { timeoutMs: 25_000 }).then((rows) => {
      setProviders(rows);
      const connected = rows.find((item) => item.connected);
      if (connected) setProvider(connected.id);
    }).catch(() => setProviders([]));
    apiRequest<Conversation[]>("/assistant/conversations").then(setConversations).catch(() => setConversations([]));
    apiRequest<Training[]>("/trainings").then(setTrainings).catch(() => setTrainings([]));
  }, []);
  // Die Freigabe gilt, bis sich die Kurzfassung ändert; dann passt die Prüfsumme nicht mehr.
  useEffect(() => { try { setApproved(localStorage.getItem(APPROVAL)); } catch { /* dann jedes Mal neu bestätigen */ } }, []);
  function approve(digest: string | null) {
    setApproved(digest);
    try { if (digest) localStorage.setItem(APPROVAL, digest); else localStorage.removeItem(APPROVAL); } catch { /* nur Komfort */ }
  }
  useEffect(() => {
    apiRequest<Context>("/assistant/context").then(setContext).catch(() => setContext(null));
  }, [reviewKey]);
  useEffect(() => {
    let current = true;
    setModels([]); setModel("");
    if (!providers?.find((item) => item.id === provider)?.connected) return;
    apiRequest<{ models: string[]; recommendation?: { model?: string | null } }>(`/providers/${provider}/models?task=chat`, {}, { timeoutMs: 25_000 })
      .then((data) => { if (current) { setModels(data.models); setModel(data.recommendation?.model ?? data.models[0] ?? ""); } })
      .catch((reason: unknown) => { if (current) setError(errorText(reason, "Modelle konnten nicht geladen werden.")); });
    return () => { current = false; };
  }, [provider, providers]);
  // Nur im Chatfenster scrollen, nie die ganze Seite: Chat ans Ende, Stellenliste zum besten Treffer.
  useEffect(() => { const box = scroller.current; if (box) box.scrollTop = mode === "chat" ? box.scrollHeight : 0; }, [lines, busy, mode, found]);

  async function openConversation(id: string) {
    setError(""); setMode("chat");
    if (!id) { setConversationId(null); setLines([]); return; }
    try {
      const detail = await apiRequest<{ messages: Line[] }>("/assistant/conversations/" + id);
      setConversationId(id); setLines(detail.messages);
    } catch (reason) { setError(errorText(reason, "Chat konnte nicht geladen werden.")); }
  }

  async function sendChat(text: string) {
    let id = conversationId;
    if (!id) { id = (await apiRequest<{ id: string }>("/assistant/conversations", { method: "POST" })).id; setConversationId(id); }
    setLines((current) => [...current, { role: "user", content: text }]); setInput("");
    try {
      const result = await apiRequest<{ answer: string }>("/assistant/chat", json("POST", {
        provider, model, conversation_id: id, messages: [{ role: "user", content: text }], context_digest: useProfile ? approved : null,
      }), { timeoutMs: 440_000 });
      setLines((current) => [...current, { role: "assistant", content: result.answer }]);
      setConversations(await apiRequest<Conversation[]>("/assistant/conversations"));
    } catch (reason) { setLines((current) => current.slice(0, -1)); setInput(text); throw reason; }
  }

  async function searchJobs(text: string) {
    let id = conversationId;
    if (!id) { id = (await apiRequest<{ id: string }>("/assistant/conversations", { method: "POST" })).id; setConversationId(id); }
    const question: Line = { role: "user", content: JOBS + text };
    setMode("chat"); setInput(""); setLines((current) => [...current, question]);
    try {
      const result = await apiRequest<{ job_ids: string[]; hidden_ids: string[]; summary: string }>("/assistant/job-search",
        json("POST", { query: text, provider, model, context_digest: approved, conversation_id: id }), { timeoutMs: 440_000 });
      await reloadJobs(); setFound(result.job_ids);
      setLines((current) => [...current, { role: "assistant", content: result.summary, ids: result.job_ids, hidden: result.hidden_ids }]);
      setConversations(await apiRequest<Conversation[]>("/assistant/conversations"));
    } catch (reason) { setLines((current) => current.slice(0, -1)); setInput(text); setMode("search"); throw reason; }
  }

  async function searchTrainings(text: string) {
    let id = conversationId;
    if (!id) { id = (await apiRequest<{ id: string }>("/assistant/conversations", { method: "POST" })).id; setConversationId(id); }
    setMode("chat"); setInput(""); setLines((current) => [...current, { role: "user", content: TRAININGS + text }]);
    try {
      const result = await apiRequest<{ training_ids: string[]; summary: string }>("/trainings/search",
        json("POST", { query: text, provider, model, context_digest: approved, conversation_id: id }), { timeoutMs: 440_000 });
      setTrainings(await apiRequest<Training[]>("/trainings"));
      setLines((current) => [...current, { role: "assistant", content: result.summary, trainings: result.training_ids }]);
      setConversations(await apiRequest<Conversation[]>("/assistant/conversations"));
    } catch (reason) { setLines((current) => current.slice(0, -1)); setInput(text === DEFAULT_TRAINING_QUERY ? "" : text); setMode("training"); throw reason; }
  }
  async function changeTraining(training: Training, change: Partial<Pick<Training, "status" | "user_rating">>) {
    setError("");
    try {
      const updated = await apiRequest<Training>("/trainings/" + training.id, json("PATCH", change));
      setTrainings((current) => current.map((item) => item.id === updated.id ? updated : item));
    } catch (reason) { setError(errorText(reason, "Die Änderung konnte nicht gespeichert werden.")); }
  }

  // «Suche im Chat starten» bei den Suchregeln.
  useEffect(() => {
    if (!searchRequest || busy) return;
    document.getElementById("chat-title")?.scrollIntoView({ behavior: "smooth" });
    if (!model || !canSearch) { setError("Die Suche braucht dein verbundenes Claude- oder ChatGPT-Abo."); return; }
    if (!useProfile) { setMode("search"); setError("Gib zuerst dein Profil frei, dann starte die Suche nochmals."); if (approval.current) approval.current.open = true; return; }
    void run(() => searchJobs(DEFAULT_QUERY));
  }, [searchRequest]); // eslint-disable-line react-hooks/exhaustive-deps

  async function run(action: () => Promise<void>) {
    setBusy(true); setError("");
    try { await action(); }
    catch (reason) { setError(errorText(reason, "Die Anfrage ist fehlgeschlagen.")); }
    finally { setBusy(false); }
  }

  async function submit() {
    const text = input.trim();
    if (!text || !model || busy) return;
    await run(() => mode === "chat" ? sendChat(text) : mode === "search" ? searchJobs(text) : searchTrainings(text));
  }

  const known = new Map(applications.map((item) => [item.job_id, item]));
  const inRange = (job: Job) => job.ai_fit_score === null || (job.ai_fit_score >= range.score_min && job.ai_fit_score <= range.score_max);
  const card = (job: Job) => <JobCard key={job.id} job={job} application={known.get(job.id)} onCategory={onCategory} onRate={onRate}/>;
  const byId = (ids: string[] = []) => ids.map((id) => jobs.find((job) => job.id === id)).filter((job): job is Job => Boolean(job));
  const folded = (list: Job[]) => list.length > 0 && <details className="hidden-jobs"><summary>{list.length === 1 ? "1 ausgeblendete Stelle ansehen" : list.length + " ausgeblendete ansehen"}</summary>{list.map(card)}</details>;
  const unfiled = jobs.filter((job) => !known.has(job.id));
  const shown = found.length ? byId(found) : unfiled.filter(inRange).slice(0, 10);
  const outside = unfiled.filter((job) => !inRange(job)).slice(0, 20);
  const trainingCard = (item: Training) => <TrainingCard key={item.id} training={item} onChange={(training, change) => void changeTraining(training, change)}/>;
  const savedTrainings = trainings.filter((item) => item.status === "gemerkt");
  const newTrainings = trainings.filter((item) => item.status === "neu");
  const hiddenTrainings = trainings.filter((item) => item.status === "ausgeblendet");
  const lastLine = lines.at(-1)?.content ?? "";
  const searching = mode !== "chat" || lastLine.startsWith(JOBS) || lastLine.startsWith(TRAININGS);
  const searchBlocked = mode !== "chat" && (!canSearch || !useProfile);

  return <section className="dash-card chat" aria-labelledby="chat-title">
    <header className="chat-head"><Info topic="chat" id="chat-title"/>
      <div className="segmented" role="group" aria-label="Modus">
        <button type="button" aria-pressed={mode === "chat"} onClick={() => setMode("chat")}><MessageCircle size={15}/> Chat</button>
        <button type="button" aria-pressed={mode === "search"} onClick={() => setMode("search")}><Search size={15}/> Stellen</button>
        <button type="button" aria-pressed={mode === "training"} onClick={() => setMode("training")}><GraduationCap size={16}/> Weiterbildungen</button>
      </div>
    </header>
    <div className="chat-options">
      <select aria-label="KI-Verbindung" value={provider} onChange={(event) => { setProvider(event.target.value); setError(""); }}>{(providers ?? []).map((item) => <option key={item.id} value={item.id} disabled={!item.connected}>{item.name}{item.connected ? "" : " (nicht verbunden)"}</option>)}</select>
      <select aria-label="Modell" value={model} onChange={(event) => setModel(event.target.value)} disabled={!models.length}>{models.length ? models.map((item) => <option key={item}>{item}</option>) : <option value="">Kein Modell</option>}</select>
      {mode === "chat" && <><select aria-label="Früherer Chat" value={conversationId ?? ""} onChange={(event) => void openConversation(event.target.value)}><option value="">Neuer Chat</option>{conversations.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select>
        <button type="button" className="icon-button" aria-label="Neuen Chat beginnen" onClick={() => void openConversation("")}><Plus size={17}/></button></>}
    </div>
    {providers && !subscriptions.some((item) => item.connected) && <p className="dash-notice">{selected?.message ?? subscriptions[0]?.message ?? "Die lokale API ist nicht erreichbar."} <Link href="/einstellungen">Verbindung ansehen</Link></p>}

    <div className="chat-scroll" aria-live="polite" ref={scroller}>
      {mode === "chat" ? <>
        {lines.length === 0 && !busy && <p className="chat-empty">Frag zum Beispiel: «Welche Rolle passt zu meinen Stärken?»</p>}
        {lines.map((line, index) => <Fragment key={index}>
          <div className={"bubble " + line.role}>{line.role === "assistant" ? <RichText text={line.content}/> : line.content}</div>
          {byId(line.ids).map(card)}
          {trainings.filter((item) => line.trainings?.includes(item.id)).map(trainingCard)}
          {folded(byId(line.hidden))}
        </Fragment>)}
      </> : mode === "training" ? <>
        <div className="training-start"><p>Findet Kurse und Abschlüsse zu deinem Ikigai und zu dem, was deine Zielstellen verlangen. Das Gremium schätzt jeden Treffer ein.</p>
          <button type="button" className="dash-primary" disabled={busy || !model || searchBlocked} onClick={() => void run(() => searchTrainings(DEFAULT_TRAINING_QUERY))}><Search size={16}/> Passende Weiterbildungen suchen</button>
          {searchBlocked && <p className="dash-muted">{!canSearch ? "Dafür brauchst du dein verbundenes Claude- oder ChatGPT-Abo." : "Gib dafür unten zuerst dein Profil frei."}</p>}</div>
        {savedTrainings.length > 0 && <h3>Gemerkt</h3>}{savedTrainings.map(trainingCard)}
        {newTrainings.length > 0 && <h3>Gefunden</h3>}{newTrainings.map(trainingCard)}
        {hiddenTrainings.length > 0 && <details className="hidden-jobs"><summary>{hiddenTrainings.length} ausgeblendet</summary>{hiddenTrainings.map(trainingCard)}</details>}
      </> : <>
        {shown.length === 0 && !busy && <p className="chat-empty">Starte oben die Suche oder beschreibe unten, was du suchst. Die Treffer erscheinen hier mit Score, Link und Life-Ticker-Auswahl.</p>}
        {!found.length && shown.length > 0 && <p className="dash-muted">Gefundene Stellen, die du noch nicht abgelegt hast</p>}
        {shown.map(card)}
        {folded(outside)}
      </>}
      {busy && <p className="dash-muted">{!searching ? assistant + " antwortet …" : assistant + " durchsucht das Web. Das kann einige Minuten dauern …"}</p>}
    </div>

    {error && <p className="dash-error" role="alert">{error}</p>}
    <details className="context-check" ref={approval}><summary>{useProfile ? "Profil wird mitgesendet" : mode !== "chat" ? "Für die Suche zuerst Profil freigeben" : "Profil wird nicht mitgesendet"}</summary>
      {context?.available ? <><p className="dash-muted">Höchstens diese bereinigte Kurzfassung geht mit deiner Anfrage mit, bei der Stellensuche nur ein Teil davon. Neue Stellenbewertungen (Titel, Firma, Note) kommen automatisch dazu, bei Fragen zu Stellen auch deine Suchregeln und die zuletzt gezeigten Inserate (Titel, Firma, Ort). Bei der Suche nach Weiterbildungen gehen Titel und Anforderungen oder Kurzbeschrieb von höchstens sechs Stellen mit, die du verfolgst oder gut bewertet hast, ohne Firma und Notizen, dazu die zuletzt gezeigten Weiterbildungen und deine Bewertungen. Prüfe, ob noch etwas Persönliches darin steht.</p><pre>{JSON.stringify(context.context, null, 2)}</pre>
        <label><input type="checkbox" checked={useProfile} onChange={(event) => approve(event.target.checked ? context.digest : null)}/> Geprüft, mitsenden</label></>
        : <p className="dash-muted">Gib zuerst dein Karriereprofil unter <Link href="/einstellungen/wissen">Master-Wissen</Link> frei.</p>}
    </details>
    <form className="chat-form" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <textarea rows={2} aria-label={mode === "chat" ? "Nachricht" : "Suchauftrag"} value={input} maxLength={mode === "chat" ? 8000 : 600} onChange={(event) => setInput(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); if (!searchBlocked) void submit(); } }}
        placeholder={mode === "chat" ? "Nachricht an " + assistant : mode === "search" ? "z. B. Projektleitung Bildung, Zürich, 80 bis 100 Prozent" : "Eigener Wunsch, z. B. Zertifikat in Projektmanagement, online, bis 3000 Franken"}/>
      <button type="submit" className="dash-primary" aria-label={mode === "chat" ? "Senden" : mode === "search" ? "Stellen suchen" : "Weiterbildungen suchen"} disabled={busy || !input.trim() || !model || searchBlocked}>{mode === "chat" ? <ArrowUp size={18}/> : <Search size={18}/>}</button>
    </form>
  </section>;
}
