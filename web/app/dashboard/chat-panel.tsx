"use client";
import Info from "./info";
import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUp, GraduationCap, Plus, Search, MessageCircle } from "lucide-react";
import { apiRequest } from "../../lib/api";
import JobCard from "./job-card";
import ProfilePreview from "./profile-preview";
import RichText from "./rich-text";
import RunStatus from "./run-status";
import TrainingCard from "./training-card";
import { errorText, json, type Application, type Job, type ChatStatus, type Range, type Training } from "./types";

type Line = { role: "user" | "assistant"; content: string; ids?: string[]; hidden?: string[]; trainings?: string[] };
const DEFAULT_QUERY = "Passende Stellen gemäss meinem Profil und Master-Prompt";
const DEFAULT_TRAINING_QUERY = "Passende Weiterbildungen gemäss meinem Ikigai, meinem Profil und meinen Zielstellen";
const JOBS = "Stellensuche: ";
const TRAININGS = "Weiterbildungen: ";
const APPROVAL = "careeros-profile-approval";
const BASIS = "careeros-search-basis";
type Basis = "profile" | "ikigai" | "none";
const LINK = /(?:https?:\/\/|www\.)\S+/i;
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
  const [chosenBasis, setChosenBasis] = useState<Basis>("profile");
  const [runId, setRunId] = useState("");
  const cancelled = useRef(false);
  const pendingSearch = useRef(false);
  const scroller = useRef<HTMLDivElement>(null);

  const selected = providers?.find((item) => item.id === provider);
  const canSearch = Boolean(selected?.connected) && SUBSCRIPTIONS.includes(provider);
  const assistant = provider === "codex" ? "ChatGPT" : "Claude";
  const subscriptions = providers?.filter((item) => SUBSCRIPTIONS.includes(item.id)) ?? [];
  const useProfile = Boolean(context?.available && approved && context.digest === approved);
  // Ohne ausgefülltes Profil gibt es nichts mitzusenden.
  const emptyProfile = context !== null && !context.context;
  const basis: Basis = mode === "training" ? "profile" : emptyProfile ? "none" : chosenBasis;
  const ready = basis === "none" || useProfile;
  const digest = basis === "none" ? null : approved;

  const connected = Boolean(providers?.some((item) => SUBSCRIPTIONS.includes(item.id) && item.connected));
  useEffect(() => { if (providers) onStatus({ connected, approved: ready }); }, [providers, connected, ready]); // eslint-disable-line react-hooks/exhaustive-deps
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
  useEffect(() => { try { const saved = localStorage.getItem(BASIS); if (saved === "ikigai" || saved === "none") setChosenBasis(saved); setApproved(localStorage.getItem(APPROVAL)); } catch { /* dann jedes Mal neu bestätigen */ } }, []);
  function approve(digest: string | null) {
    setApproved(digest);
    try { if (digest) localStorage.setItem(APPROVAL, digest); else localStorage.removeItem(APPROVAL); } catch { /* nur Komfort */ }
  }
  function chooseBasis(next: Basis) {
    setChosenBasis(next); setError(""); pendingSearch.current = false;
    try { localStorage.setItem(BASIS, next); } catch { /* nur Komfort */ }
  }
  /** Der Nutzer hat die angezeigte Kurzfassung geprüft. Eine wartende Suche läuft danach los. */
  async function confirmContext() {
    if (!context?.digest) return;
    setError("");
    try {
      const next = context.available ? context : await apiRequest<Context>("/assistant/context/approve", json("POST", { context_digest: context.digest }));
      setContext(next); approve(next.digest);
      if (pendingSearch.current) { pendingSearch.current = false; void run((id) => searchJobs(DEFAULT_QUERY, id, next.digest)); }
    } catch (reason) {
      setError(errorText(reason, "Die Freigabe konnte nicht gespeichert werden."));
      apiRequest<Context>("/assistant/context").then(setContext).catch(() => undefined);
    }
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
  // Nur im Chatfenster scrollen, nie die ganze Seite: zum Anfang der neusten Antwort, beim Warten ans Ende, Stellenliste zum besten Treffer.
  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const answer = busy ? undefined : [...box.querySelectorAll(".bubble.assistant")].at(-1);
    box.scrollTop = mode !== "chat" ? 0 : answer ? box.scrollTop + answer.getBoundingClientRect().top - box.getBoundingClientRect().top - 14 : box.scrollHeight;
  }, [lines, busy, mode, found]);

  async function openConversation(id: string) {
    setError(""); setMode("chat");
    if (!id) { setConversationId(null); setLines([]); return; }
    try {
      const detail = await apiRequest<{ messages: Line[] }>("/assistant/conversations/" + id);
      setConversationId(id); setLines(detail.messages);
    } catch (reason) { setError(errorText(reason, "Chat konnte nicht geladen werden.")); }
  }

  async function sendChat(text: string, run_id: string) {
    let id = conversationId;
    if (!id) { id = (await apiRequest<{ id: string }>("/assistant/conversations", { method: "POST" })).id; setConversationId(id); }
    setLines((current) => [...current, { role: "user", content: text }]); setInput("");
    try {
      const result = await apiRequest<{ answer: string; job_ids: string[] }>("/assistant/chat", json("POST", {
        provider, model, conversation_id: id, messages: [{ role: "user", content: text }], context_digest: digest, basis, run_id,
      }), { timeoutMs: 500_000 });
      if (result.job_ids.length) await reloadJobs();
      setLines((current) => [...current, { role: "assistant", content: result.answer, ids: result.job_ids }]);
      setConversations(await apiRequest<Conversation[]>("/assistant/conversations"));
    } catch (reason) { setLines((current) => current.slice(0, -1)); setInput(text); throw reason; }
  }

  async function searchJobs(text: string, run_id: string, context_digest = digest) {
    let id = conversationId;
    if (!id) { id = (await apiRequest<{ id: string }>("/assistant/conversations", { method: "POST" })).id; setConversationId(id); }
    const question: Line = { role: "user", content: JOBS + text };
    setMode("chat"); setInput(""); setLines((current) => [...current, question]);
    try {
      const result = await apiRequest<{ job_ids: string[]; hidden_ids: string[]; summary: string }>("/assistant/job-search",
        json("POST", { query: text, provider, model, context_digest, basis, run_id, conversation_id: id }), { timeoutMs: 800_000 });
      await reloadJobs(); setFound(result.job_ids);
      setLines((current) => [...current, { role: "assistant", content: result.summary, ids: result.job_ids, hidden: result.hidden_ids }]);
      setConversations(await apiRequest<Conversation[]>("/assistant/conversations"));
    } catch (reason) { setLines((current) => current.slice(0, -1)); setInput(text); setMode("search"); throw reason; }
  }

  async function searchTrainings(text: string, run_id: string) {
    let id = conversationId;
    if (!id) { id = (await apiRequest<{ id: string }>("/assistant/conversations", { method: "POST" })).id; setConversationId(id); }
    setMode("chat"); setInput(""); setLines((current) => [...current, { role: "user", content: TRAININGS + text }]);
    try {
      const result = await apiRequest<{ training_ids: string[]; summary: string }>("/trainings/search",
        json("POST", { query: text, provider, model, context_digest: approved, run_id, conversation_id: id }), { timeoutMs: 440_000 });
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
    if (chosenBasis === "none" || emptyProfile) { setMode("search"); setError("Ohne Profil braucht die Suche einen Auftrag. Beschreibe unten kurz, was du suchst."); return; }
    if (!useProfile) { setMode("search"); pendingSearch.current = true; return; }
    void run((id) => searchJobs(DEFAULT_QUERY, id, approved));
  }, [searchRequest]); // eslint-disable-line react-hooks/exhaustive-deps

  async function run(action: (runId: string) => Promise<void>) {
    const id = crypto.randomUUID();
    cancelled.current = false;
    setRunId(id); setBusy(true); setError("");
    try { await action(id); }
    catch (reason) { if (!cancelled.current) setError(errorText(reason, "Die Anfrage ist fehlgeschlagen.")); }
    finally { setBusy(false); }
  }

  function cancelRun() {
    cancelled.current = true;
    apiRequest("/assistant/runs/" + runId + "/cancel", { method: "POST" }).catch(() => undefined);
  }

  async function submit() {
    const text = input.trim();
    if (!text || !model || busy || blocked) return;
    // Ein Link soll gelesen werden, nicht gesucht.
    if (mode === "search" && LINK.test(text)) setMode("chat");
    await run((id) => mode === "chat" || (mode === "search" && LINK.test(text)) ? sendChat(text, id) : mode === "search" ? searchJobs(text, id) : searchTrainings(text, id));
  }

  const known = new Map(applications.map((item) => [item.job_id, item]));
  const inRange = (job: Job) => job.ai_fit_score === null || (job.ai_fit_score >= range.score_min && job.ai_fit_score <= range.score_max);
  const card = (job: Job) => <JobCard key={job.id} job={job} application={known.get(job.id)} onCategory={onCategory} onRate={onRate}/>;
  const byId = (ids: string[] = []) => ids.map((id) => jobs.find((job) => job.id === id)).filter((job): job is Job => Boolean(job));
  /** Was darunter als Karte steht, braucht es im Text nicht nochmals. */
  const withoutCards = (line: Line) => { const cards = byId(line.ids); return line.content.split("\n").filter((row) => !cards.some((job) => row.endsWith(" · " + job.original_url))).join("\n"); };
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
  const blocked = !ready || (mode !== "chat" && !canSearch);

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
          <div className={"bubble " + line.role}>{line.role === "assistant" ? <RichText text={withoutCards(line)}/> : line.content}</div>
          {byId(line.ids).map(card)}
          {trainings.filter((item) => line.trainings?.includes(item.id)).map(trainingCard)}
          {folded(byId(line.hidden))}
        </Fragment>)}
      </> : mode === "training" ? <>
        <div className="training-start"><p>Findet Kurse und Abschlüsse zu deinem Ikigai und zu dem, was deine Zielstellen verlangen. Das Gremium schätzt jeden Treffer ein.</p>
          <button type="button" className="dash-primary" disabled={busy || !model || blocked} onClick={() => void run((id) => searchTrainings(DEFAULT_TRAINING_QUERY, id))}><Search size={16}/> Passende Weiterbildungen suchen</button>
          {blocked && <p className="dash-muted">{!canSearch ? "Dafür brauchst du dein verbundenes Claude- oder ChatGPT-Abo." : "Gib dafür unten zuerst die Kurzfassung deines Profils frei."}</p>}</div>
        {savedTrainings.length > 0 && <h3>Gemerkt</h3>}{savedTrainings.map(trainingCard)}
        {newTrainings.length > 0 && <h3>Gefunden</h3>}{newTrainings.map(trainingCard)}
        {hiddenTrainings.length > 0 && <details className="hidden-jobs"><summary>{hiddenTrainings.length} ausgeblendet</summary>{hiddenTrainings.map(trainingCard)}</details>}
      </> : <>
        {shown.length === 0 && !busy && <p className="chat-empty">Starte oben die Suche oder beschreibe unten, was du suchst. Die Treffer erscheinen hier mit Score, Link und Kategorie.</p>}
        {!found.length && shown.length > 0 && <p className="dash-muted">Gefundene Stellen, die du noch nicht abgelegt hast. <Link href="/jobs">Alle Stellen ansehen</Link></p>}
        {shown.map(card)}
        {folded(outside)}
      </>}
      {busy && <RunStatus key={runId} runId={runId} onCancel={cancelRun} label={!searching ? assistant + " antwortet …" : assistant + " durchsucht das Web. Das kann einige Minuten dauern …"}/>}
    </div>

    {error && <p className="dash-error" role="alert">{error}</p>}
    {mode !== "training" && !emptyProfile && <label className="basis">Grundlage
      <select value={chosenBasis} disabled={busy} onChange={(event) => chooseBasis(event.target.value as Basis)}>
        <option value="profile">Ikigai und Lebenslauf</option>
        <option value="ikigai">Nur Ikigai, ohne Lebenslauf</option>
        <option value="none">Ohne Profil, nur mein Text</option>
      </select></label>}
    {emptyProfile ? <p className="dash-muted">{mode === "training" ? "Dafür braucht es dein Profil." : "Noch ohne Profil. Beschreibe selbst, was du suchst."} <Link href="/ikigai-interview">Ikigai ausfüllen</Link></p>
      : basis !== "none" && context && <details key={useProfile ? "ok" : "offen"} className="context-check" open={!useProfile}>
        <summary>{useProfile ? "Profil wird mitgesendet" : "Einmal prüfen: Das geht von deinem Profil mit"}</summary>
        <p className="dash-muted">{context.available || !approved ? "Nur diese Kurzfassung geht an die KI, ohne Namen und Kontaktdaten." : "Dein Profil hat sich geändert, deshalb prüfst du es nochmals. Nur diese Kurzfassung geht an die KI, ohne Namen und Kontaktdaten."}{basis === "ikigai" ? " Überblick, Stationen, Ausbildung und Kompetenzen bleiben hier, weil du ohne Lebenslauf suchst." : ""}</p>
        <ProfilePreview context={context.context} withoutCv={basis === "ikigai"}/>
        {useProfile ? <button type="button" className="dash-secondary" onClick={() => approve(null)}>Freigabe zurücknehmen</button>
          : <button type="button" className="dash-primary" disabled={busy} onClick={() => void confirmContext()}>Geprüft, mitsenden</button>}
        <details><summary>Was sonst noch mitgeht</summary><p className="dash-muted">Bei Fragen zu Stellen und bei der Stellensuche: deine Suchregeln, deine Stellenbewertungen (Titel, Firma, Note) und die zuletzt gezeigten Inserate (Titel, Firma, Ort). Bei der Suche nach Weiterbildungen: Titel und Anforderungen oder Kurzbeschrieb von höchstens sechs Stellen, die du verfolgst oder gut bewertet hast, ohne Firma und Notizen, dazu die zuletzt gezeigten Weiterbildungen und deine Bewertungen.</p></details>
      </details>}
    {basis === "none" && !emptyProfile && <p className="dash-muted">Dein Profil bleibt hier. Mit gehen nur dieser Chat und deine Regeln.</p>}
    {ready && <form className="chat-form" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <textarea rows={2} aria-label={mode === "chat" ? "Nachricht" : "Suchauftrag"} value={input} maxLength={mode === "chat" ? 8000 : 600} onChange={(event) => setInput(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void submit(); } }}
        placeholder={mode === "chat" ? "Nachricht oder Link an " + assistant : mode === "search" ? "z. B. Projektleitung Bildung, Zürich, 80 bis 100 Prozent" : "Eigener Wunsch, z. B. Zertifikat in Projektmanagement, online, bis 3000 Franken"}/>
      <button type="submit" className="dash-primary" aria-label={mode === "chat" ? "Senden" : mode === "search" ? "Stellen suchen" : "Weiterbildungen suchen"} disabled={busy || !input.trim() || !model || blocked}>{mode === "chat" ? <ArrowUp size={18}/> : <Search size={18}/>}</button>
    </form>}
  </section>;
}
