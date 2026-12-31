"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, LoaderCircle, Save, Sparkles, ShieldCheck } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { t } from "../../lib/i18n";
import AiConnect from "../ai-connect";
import "./ikigai-interview.css";
import { commas, lines, names, stations, type Entry } from "../../lib/profile-entries";
import { demographics, questions } from "../../lib/ikigai-questions";
import { isAnswered, progressOf, readShortAnswers, shortQuestions, type Form, type ShortAnswer } from "../../lib/ikigai-short";
import ShortQuestionFields from "./short-question";

type SynthesisResult = {
  executive_summary: string;
  recurring_patterns: { pattern: string; evidence: string; interpretation: string }[];
  four_perspectives: Record<string, string>;
  tensions_and_questions: { tension: string; why_it_matters: string; question: string }[];
  career_directions: {
    title: string; rationale: string; role_examples: string[]; industries: string[];
    fit_signals: string[]; gaps_and_uncertainties: string[]; "30_day_experiment": string;
  }[];
  work_environment: string[];
  non_negotiables: string[];
  next_steps: string[];
  confidence: "low" | "medium" | "high";
};
type IkigaiInterview = {
  answers?: Record<string, string>;
  demographics?: Record<string, string>;
  current_step?: number;
  completed?: boolean;
  form?: Form;
  short?: { answers?: Record<string, ShortAnswer>; current_step?: number; completed?: boolean };
  [key: string]: unknown;
};
type IkigaiData = {
  interview?: IkigaiInterview;
  synthesis?: { result?: SynthesisResult | null; outdated?: boolean; [key: string]: unknown } | null;
  [key: string]: unknown;
};
type Profile = {
  full_name?: string | null;
  professional_summary?: string | null;
  work_history?: unknown[];
  education?: unknown[];
  skills?: unknown[];
  languages?: unknown[];
  interests?: string[];
  values?: string[];
  preferences?: Record<string, unknown>;
  ikigai?: IkigaiData | null;
  likert_assessments?: unknown[];
};
type PreviewResponse = {
  payload: Record<string, unknown>;
  notice: string;
  review_token: string;
  excluded_fields: string[];
};
type SynthesisResponse = { synthesis: SynthesisResult };

const emptyAnswers = () => Object.fromEntries(questions.map((_, i) => ["q" + String(i + 1).padStart(2, "0"), ""])) as Record<string, string>;
/** Diese Angaben gehören dem Karriereprofil. Der Fragebogen zeigt und ändert dieselben Daten. */
const fromProfile = (profile: Profile | null): Record<string, string> => Object.fromEntries(Object.entries({
  region: String(profile?.preferences?.location ?? ""), education_context: lines(profile?.education as Entry[]),
  experience_context: lines(profile?.work_history as Entry[]), languages_context: commas(profile?.languages as Entry[]),
}).filter(([, value]) => value));
const MULTILINE = ["education_context", "experience_context"];
const SHORT_CONTEXT = ["region", "current_situation", "education_context", "experience_context", "languages_context", "mobility_context"];
const FORMS: Record<Form, { name: string; detail: string }> = {
  short: { name: "Kurzform", detail: `${shortQuestions.length} Fragen zum Ankreuzen. Gut für den Einstieg, in wenigen Minuten gemacht.` },
  long: { name: "Langform", detail: `${questions.length} offene Fragen. Für ein genaueres Bild, in deinem Tempo und mit Pausen.` },
};
/** Zuletzt gespeicherte Stelle in einer der beiden Formen. */
function savedStep(interview: IkigaiInterview | undefined, form: Form) {
  const step = Number((form === "short" ? interview?.short?.current_step : interview?.current_step) ?? -1);
  const total = form === "short" ? shortQuestions.length : questions.length;
  return Number.isInteger(step) && step >= -1 && step < total ? step : -1;
}
const perspectiveLabels: Record<string, string> = {
  love: "Was dich begeistert",
  good_at: "Was du gut kannst",
  world_needs: "Was die Welt braucht",
  paid_for: "Wofür du bezahlt werden kannst",
};

export default function IkigaiInterviewPage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>(emptyAnswers);
  const [context, setContext] = useState<Record<string, string>>({});
  const [short, setShort] = useState<Record<string, ShortAnswer>>(() => readShortAnswers(null));
  const [form, setForm] = useState<Form | null>(null);
  const [fresh, setFresh] = useState(false);
  const [step, setStep] = useState(-1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [provider, setProvider] = useState("claude_code");
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState("");
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [consent, setConsent] = useState(false);
  const [synthesis, setSynthesis] = useState<SynthesisResult | null>(null);
  const [synthesisBusy, setSynthesisBusy] = useState(false);
  const [synthesisError, setSynthesisError] = useState("");
  const [pausing, setPausing] = useState(false);
  const [connected, setConnected] = useState<string[] | null>(null);
  const [connections, setConnections] = useState(0);

  // Nach 45 Sekunden ohne Eingabe kurz Mut machen, statt zu drängen.
  useEffect(() => {
    setPausing(false);
    if (step < 0) return;
    const timer = setTimeout(() => setPausing(true), 45_000);
    return () => clearTimeout(timer);
  }, [step, answers, short]);

  useEffect(() => {
    apiRequest<Profile | null>("/profile").then((data) => {
      setProfile(data);
      setSynthesis(data?.ikigai?.synthesis?.result ?? null);
      const interview = data?.ikigai?.interview ?? {};
      setContext({ ...(interview.demographics ?? {}), ...fromProfile(data) });
      setAnswers({ ...emptyAnswers(), ...(interview.answers ?? {}) });
      setShort(readShortAnswers(interview.short?.answers));
      const params = new URLSearchParams(window.location.search);
      // «Neu ausfüllen»: Zuerst die Form wählen; nur diese beginnt leer, und erst beim Speichern wird sie ersetzt.
      if (params.has("neu")) { setFresh(true); return; }
      const wanted = params.get("form");
      const start: Form | null = wanted === "kurz" ? "short" : wanted === "lang" ? "long" : progressOf(interview).form;
      if (start) { setForm(start); setStep(savedStep(interview, start)); }
    }).catch((e: unknown) => setError(e instanceof Error ? e.message : "Profil konnte nicht geladen werden."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    setModels([]); setModel(""); setPreview(null); setConsent(false);
    apiRequest<{ models: string[]; recommendation?: { model?: string | null } }>(`/providers/${provider}/models`)
      .then((data) => { setModels(data.models ?? []); setModel(data.recommendation?.model ?? data.models?.[0] ?? ""); })
      .catch(() => setModels([]));
  }, [provider, connections]);

  useEffect(() => {
    apiRequest<{ id: string; connected: boolean }[]>("/providers", {}, { timeoutMs: 25_000 })
      .then((rows) => setConnected(rows.filter((row) => row.connected).map((row) => row.id)))
      .catch(() => setConnected(null));
  }, [connections]);

  const total = form === "short" ? shortQuestions.length : questions.length;
  const longCount = useMemo(() => Object.values(answers).filter((v) => v.trim()).length, [answers]);
  const shortCount = useMemo(() => Object.values(short).filter(isAnswered).length, [short]);
  const answeredCount = form === "short" ? shortCount : longCount;
  const progress = step < 0 ? 0 : Math.round(((step + 1) / total) * 100);
  const current = questions[Math.max(0, Math.min(step, questions.length - 1))];
  const currentShort = shortQuestions[Math.max(0, Math.min(step, shortQuestions.length - 1))];
  const state = progressOf(profile?.ikigai?.interview);
  const asked = demographics.filter((item) => form === "long" || SHORT_CONTEXT.includes(item.key));
  const outdated = Boolean(profile?.ikigai?.synthesis?.outdated);

  function choose(next: Form) {
    if (fresh) {
      if (next === "short") setShort(readShortAnswers(null)); else setAnswers(emptyAnswers());
      setFresh(false);
    }
    setForm(next); setStep(fresh ? -1 : savedStep(profile?.ikigai?.interview, next)); setError(""); setNotice("");
  }

  /** Vor dem Wechsel speichern, damit in keiner Form etwas verloren geht. */
  async function switchForm(next: Form) {
    if (next === form || saving) return;
    const saved = answeredCount > 0 ? await persist() : profile;
    if (answeredCount > 0 && !saved) return;
    setForm(next); setStep(savedStep(saved?.ikigai?.interview, next)); setError("");
    setNotice(`Du bist jetzt in der ${FORMS[next].name}. Deine Antworten in der ${FORMS[next === "short" ? "long" : "short"].name} bleiben erhalten.`);
  }

  async function persist(nextStep = step, final = false): Promise<Profile | null> {
    setSaving(true); setError(""); setNotice("");
    const old = profile?.ikigai?.interview;
    // Nur die gerade offene Form ändern. Abgeschlossen bleibt sie, solange alle Fragen beantwortet sind.
    const edited = form === "short"
      ? { short: { answers: short, current_step: nextStep, completed: final || (old?.short?.completed === true && shortCount === shortQuestions.length) } }
      : { answers, current_step: nextStep, completed: final || (old?.completed === true && longCount === questions.length), question_count: questions.length };
    const nextIkigai = {
      ...(profile?.ikigai ?? {}),
      // Die bisherige Auswertung bleibt sichtbar, bis eine neue sie ersetzt.
      synthesis: profile?.ikigai?.synthesis ? { ...profile.ikigai.synthesis, outdated: true } : null,
      interview: {
        ...(old ?? {}),
        schema_version: 2,
        ...edited,
        form: form ?? "long",
        demographics: context,
        updated_at: new Date().toISOString(),
      },
    };
    const payload = {
      full_name: profile?.full_name ?? null,
      professional_summary: profile?.professional_summary ?? null,
      work_history: stations(context.experience_context ?? "", profile?.work_history as Entry[]),
      education: stations(context.education_context ?? "", profile?.education as Entry[]),
      skills: profile?.skills ?? [],
      languages: names(context.languages_context ?? "", profile?.languages as Entry[]),
      interests: profile?.interests ?? [],
      values: profile?.values ?? [],
      preferences: { ...(profile?.preferences ?? {}), location: (context.region ?? "").trim() },
      ikigai: nextIkigai,
      likert_assessments: profile?.likert_assessments ?? [],
      change_note: final ? "Ikigai-Interview abgeschlossen" : "Ikigai-Interview Entwurf gespeichert",
    };
    try {
      const saved = await apiRequest<Profile>("/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }, { timeoutMs: 20000, errorMessage: "Deine Antworten konnten nicht gespeichert werden." });
      setProfile(saved);
      setNotice(final ? "Deine Antworten sind gespeichert. Du kannst jetzt eine redigierte KI-Vorschau erstellen." : "Entwurf sicher im Karriereprofil gespeichert.");
      setPreview(null); setConsent(false);
      return saved;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Speichern fehlgeschlagen.");
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function goNext() {
    const next = Math.min(total - 1, step + 1);
    if (await persist(next)) setStep(next);
  }

  async function finish() {
    const missing = form === "short" ? shortQuestions.findIndex((item) => !isAnswered(short[item.key]))
      : questions.findIndex((_, i) => !answers["q" + String(i + 1).padStart(2, "0")].trim());
    if (missing >= 0) {
      setError(form === "short" ? "Diese Frage ist noch offen. «Das weiss ich noch nicht» ist auch eine Antwort." : "Bitte beantworte alle 50 Fragen. Wenn etwas noch offen ist, kannst du das genau so notieren.");
      setStep(missing);
      return;
    }
    if (await persist(total - 1, true)) setNotice("Alle " + total + " Antworten sind im Karriereprofil gespeichert. Die KI-Synthese kann jetzt separat freigegeben werden.");
  }

  async function makePreview() {
    setSynthesisBusy(true); setSynthesisError(""); setPreview(null); setConsent(false);
    try {
      const result = await apiRequest<PreviewResponse>("/ikigai/synthesis/preview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider, model }) }, { timeoutMs: 20000, errorMessage: "Vorschau fehlgeschlagen." });
      setPreview(result);
    } catch (e) { setSynthesisError(e instanceof Error ? e.message : "Vorschau fehlgeschlagen."); }
    finally { setSynthesisBusy(false); }
  }

  async function runSynthesis() {
    if (!preview?.review_token || !consent) return;
    setSynthesisBusy(true); setSynthesisError("");
    try {
      const result = await apiRequest<SynthesisResponse>("/ikigai/synthesis/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider, model, review_token: preview.review_token, confirmed_by_user: true }) }, { timeoutMs: 200000, errorMessage: "KI-Auswertung fehlgeschlagen." });
      setSynthesis(result.synthesis); setPreview(null); setConsent(false);
      // Sonst würde das nächste Speichern die neue Auswertung mit dem alten Stand überschreiben.
      setProfile(await apiRequest<Profile>("/profile"));
    } catch (e) { setSynthesisError(e instanceof Error ? e.message : "KI-Auswertung fehlgeschlagen."); }
    finally { setSynthesisBusy(false); }
  }

  const setAnswer = (value: string) => {
    const key = "q" + String(step + 1).padStart(2, "0");
    setAnswers((old) => ({ ...old, [key]: value }));
  };

  return <main className="ikigai-page">
    <header className="ikigai-topbar">
      <Link href="/" className="ikigai-back"><ArrowLeft size={16}/> Dashboard</Link>
      <span className="ikigai-brand"><Sparkles size={17}/> CAREEROS / IKIGAI</span>
      <span className="ikigai-save-state">{saving ? <><LoaderCircle className="ikigai-spin" size={14}/> Speichert …</> : "Privater Profilentwurf"}</span>
    </header>
    <section className="ikigai-intro">
      <span className="ikigai-kicker">PERSÖNLICHE ORIENTIERUNG{form ? ` · ${total} FRAGEN` : ""}</span>
      <h1>Verstehe, was dich antreibt.<br/><em>Und wohin es dich führen kann.</em></h1>
      <p>Ein strukturiertes Gespräch über Interessen, Stärken, Werte, Beitrag und dein ideales Arbeitsleben. Antworte in deinem Tempo – du kannst jederzeit pausieren und später fortfahren.</p>
      {form && <div className="ikigai-stats"><strong>{answeredCount}<span> / {total} beantwortet</span></strong><span>{form === "short" ? "Zum Ankreuzen" : "7 Themenfelder"}</span><span>Jederzeit änderbar</span></div>}
      {form && <div className="ikigai-forms" role="group" aria-label="Form des Fragebogens">
        {(["short", "long"] as const).map((item) => <button key={item} type="button" aria-pressed={form === item} disabled={saving} onClick={() => void switchForm(item)}>{FORMS[item].name} <span>{item === "short" ? `${shortCount} / ${shortQuestions.length}` : `${longCount} / ${questions.length}`}</span></button>)}
      </div>}
    </section>
    <section className="ikigai-panel">
      {loading ? <div className="ikigai-loading"><LoaderCircle className="ikigai-spin"/> Profil wird geladen …</div> : !form ? <div className="ikigai-question">
        <span className="ikigai-section-label">DEINE WAHL</span>
        <h2>Welche Form passt dir heute?</h2>
        <p>Du kannst jederzeit wechseln und nach der Kurzform mit der Langform weitermachen. Deine Antworten bleiben in beiden erhalten.{fresh ? " Nur die Form, die du jetzt wählst, beginnt leer." : ""}</p>
        <div className="ikigai-choose">{(["short", "long"] as const).map((item) => <button key={item} type="button" onClick={() => choose(item)}><strong>{FORMS[item].name}</strong><span>{FORMS[item].detail}</span></button>)}</div>
        {error && <p className="ikigai-error" role="alert">{error}</p>}
      </div> : <>
        <div className="ikigai-progress-head"><span>{step < 0 ? "VOR DEM INTERVIEW" : "FRAGE " + (step + 1) + " / " + total}</span><span>{progress}%</span></div>
        <div className="ikigai-progress"><span style={{ width: progress + "%" }}/></div>
        {step === -1 ? <div className="ikigai-question">
          <span className="ikigai-section-label">KONTEXT · FREIWILLIGE ANGABEN</span>
          <h2>Welche Rahmenbedingungen soll deine Karriereplanung berücksichtigen?</h2>
          <p>Diese Angaben helfen, Vorschläge realistisch einzuordnen. {form === "long" ? "Alter und Lebensumstände sind freiwillig." : "Alle Angaben sind freiwillig. Die Region brauchen wir für die Stellensuche."} Lass Felder leer, die du nicht teilen möchtest.</p>
          <p>Was schon in deinem Karriereprofil steht, ist ausgefüllt. Was du hier änderst, gilt auch dort.</p>
          <div className="ikigai-context-grid">
            {asked.map((item) => { const field = { value: context[item.key] ?? "", placeholder: item.placeholder, onChange: (e: { target: { value: string } }) => setContext((old) => ({ ...old, [item.key]: e.target.value })) };
              return <label key={item.key}>{item.label}{MULTILINE.includes(item.key) ? <textarea rows={3} {...field}/> : <input {...field}/>}</label>; })}
          </div>
          <div className="ikigai-privacy-note">Deine Antworten bleiben zunächst in deinem lokalen CareerOS-Profil. Eine Übertragung an einen KI-Anbieter erfolgt nicht automatisch, sondern erst nach einer separaten Vorschau und deiner Freigabe.</div>
        </div> : form === "short" ? <div className="ikigai-question" key={currentShort.key}>
          <span className="ikigai-section-label">{t(currentShort.theme).toUpperCase()} · {String(step + 1).padStart(2, "0")}</span>
          <h2>{currentShort.prompt}</h2>
          <ShortQuestionFields question={currentShort} answer={short[currentShort.key]} onChange={(next) => setShort((all) => ({ ...all, [currentShort.key]: next }))}/>
        </div> : <div className="ikigai-question">
          <span className="ikigai-section-label">{t(current.group).toUpperCase()} · {String(step + 1).padStart(2, "0")}</span>
          <h2>{current.title}</h2>
          <p>{current.prompt}</p>
          <textarea autoFocus rows={7} value={answers["q" + String(step + 1).padStart(2, "0")]} onChange={(e) => setAnswer(e.target.value)} placeholder={current.hint ?? "Schreib frei heraus. Stichworte oder ausführliche Gedanken – beides ist willkommen."}/>
          <span className="ikigai-hint">Länger zu überlegen ist völlig in Ordnung. Es gibt keine richtigen oder falschen Antworten, und mit «Entwurf speichern» kannst du später weitermachen.</span>
          <span className="ikigai-hint" role="status">{pausing ? "Du überlegst noch? Gut so. Nimm dir die Zeit, die Frage läuft dir nicht davon." : ""}</span>
        </div>}
        <div className="ikigai-actions">
          <button className="ikigai-secondary" type="button" onClick={() => setStep((s) => Math.max(-1, s - 1))} disabled={step === -1 || saving}><ArrowLeft size={16}/> Zurück</button>
          <button className="ikigai-secondary" type="button" onClick={() => void persist()} disabled={saving}><Save size={15}/> Entwurf speichern</button>
          {step < total - 1 ? <button className="ikigai-primary" type="button" onClick={() => void goNext()} disabled={saving}>{step === -1 ? "Fragen starten" : "Nächste Frage"} <ArrowRight size={16}/></button> : <button className="ikigai-primary" type="button" onClick={() => void finish()} disabled={saving}><Check size={16}/> {form === "short" ? "Kurzform abschliessen" : "Langform abschliessen"}</button>}
        </div>
        {error && <p className="ikigai-error" role="alert">{error}</p>}
        {notice && <p className="ikigai-notice" role="status">{notice}</p>}
        {form === "short" && state.shortDone && !state.longDone && <div className="ikigai-deepen"><p>Du möchtest ein genaueres Bild? Die Langform fragt genauer nach, deine Kurzform bleibt erhalten.</p><button type="button" className="ikigai-secondary" disabled={saving} onClick={() => void switchForm("long")}>{longCount ? "Langform fortsetzen" : "Mit der Langform vertiefen"} <ArrowRight size={16}/></button></div>}
        {step >= 0 && <div className="ikigai-footer-nav"><button type="button" onClick={() => setStep(0)} disabled={saving}>Zur ersten Frage</button><span>Du kannst Antworten jederzeit über Zurück ändern.</span><button type="button" onClick={() => setStep(total - 1)} disabled={saving}>Zur letzten Frage</button></div>}
      </>}
    </section>

    {state.done && connected && (!connected.length || connections > 0) && <section className="ikigai-panel ikigai-synthesis-panel">
      <span className="ikigai-kicker">GESCHAFFT · NÄCHSTER SCHRITT</span>
      <h2 className="ikigai-synthesis-title">Mit welcher KI möchtest du dich verbinden?</h2>
      <p>Deine Antworten sind gespeichert. Für die Auswertung unten brauchst du Claude oder Gemini. ChatGPT hilft dir bei Chat und Stellensuche. Du kannst das auch später in den Einstellungen nachholen.</p>
      <AiConnect onConnected={(id) => { setConnections((value) => value + 1); if (id !== "codex") setProvider(id); }}/>
    </section>}

    {state.done && <section className="ikigai-panel ikigai-synthesis-panel">
      <span className="ikigai-kicker">NÄCHSTER SCHRITT · KI-SYNTHESE</span>
      <h2 className="ikigai-synthesis-title">Aus Antworten werden berufliche Perspektiven.</h2>
      <p>Die KI erkennt Muster, Zielkonflikte und mögliche berufliche Richtungen. Altersgruppe, Region, Ausbildung, Erfahrung, Sprachen und Mobilität können nach Prüfung in die Auswertung einfliessen; privater Freitext zu Lebensumständen bleibt lokal.{!state.longDone ? " Mit der Kurzform allein wird das Ergebnis gröber als mit der Langform." : ""}</p>
      {synthesis && outdated && <p className="ikigai-notice">Deine Antworten sind neuer als die Auswertung unten. Starte sie neu, wenn du so weit bist.</p>}
      <div className="ikigai-provider-row">
        <label>KI-Anbieter<select value={provider} onChange={(e) => setProvider(e.target.value)}><option value="claude_code">Claude (dein Abo)</option><option value="openai">OpenAI</option><option value="anthropic">Claude (API)</option><option value="gemini">Gemini</option></select></label>
        <label>Modell<select value={model} onChange={(e) => setModel(e.target.value)} disabled={!models.length}><option value="">Kein Modell verfügbar</option>{models.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
      </div>
      {!models.length && <p className="ikigai-hint">Verbinde zuerst einen Anbieter unter Einstellungen → KI-Verbindungen.</p>}
      <div className="ikigai-actions"><button className="ikigai-primary" type="button" onClick={() => void makePreview()} disabled={synthesisBusy || !model}><ShieldCheck size={16}/> Redigierte Vorschau erstellen</button></div>
      {preview && <div className="ikigai-preview">
        <h3>Prüfe genau, was übertragen wird</h3>
        <p>{preview.notice}</p>
        <p className="ikigai-excluded">Bleibt lokal: {(preview.excluded_fields ?? []).map(t).join(" · ")}</p>
        <pre>{JSON.stringify(preview.payload, null, 2)}</pre>
        <label className="ikigai-consent"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)}/> Ich habe die Vorschau geprüft und willige ein, genau diese redigierten Daten einmalig an den ausgewählten KI-Anbieter zu übertragen.</label>
        <button className="ikigai-primary" type="button" onClick={() => void runSynthesis()} disabled={!consent || synthesisBusy}>Auswertung jetzt starten <ArrowRight size={16}/></button>
      </div>}
      {synthesisBusy && <p className="ikigai-notice"><LoaderCircle className="ikigai-spin" size={14}/> KI-Auswertung läuft …</p>}
      {synthesisError && <p className="ikigai-error" role="alert">{synthesisError}</p>}
      {synthesis && <div className="ikigai-result">
        <h3>Deine persönliche Ikigai-Auswertung</h3>
        <p className="ikigai-result-summary">{synthesis.executive_summary}</p>
        <h4>Die vier Perspektiven</h4>
        <div className="ikigai-perspectives">{Object.entries(synthesis.four_perspectives ?? {}).map(([key, value]) => <article key={key}><strong>{perspectiveLabels[key] ?? key}</strong><p>{String(value)}</p></article>)}</div>
        <h4>Wiederkehrende Muster</h4>
        {(synthesis.recurring_patterns ?? []).map((item, index) => <article className="ikigai-insight" key={index}><strong>{item.pattern}</strong><p>{item.interpretation}</p><small>Bezug: {item.evidence}</small></article>)}
        <h4>Mögliche berufliche Richtungen</h4>
        {(synthesis.career_directions ?? []).map((item, index) => <article className="ikigai-direction" key={index}><span>RICHTUNG {index + 1}</span><h5>{item.title}</h5><p>{item.rationale}</p><p><strong>Rollen:</strong> {(item.role_examples ?? []).join(", ")}</p><p><strong>Branchen:</strong> {(item.industries ?? []).join(", ")}</p><p><strong>Passungssignale:</strong> {(item.fit_signals ?? []).join("; ")}</p><p><strong>Offene Lücken:</strong> {(item.gaps_and_uncertainties ?? []).join("; ")}</p><p><strong>30-Tage-Experiment:</strong> {item["30_day_experiment"]}</p></article>)}
        <h4>Passendes Arbeitsumfeld</h4><ul>{(synthesis.work_environment ?? []).map((item: string, index: number) => <li key={index}>{item}</li>)}</ul><h4>Deine nicht verhandelbaren Punkte</h4><ul>{(synthesis.non_negotiables ?? []).map((item: string, index: number) => <li key={index}>{item}</li>)}</ul><h4>Spannungen und offene Fragen</h4>
        {(synthesis.tensions_and_questions ?? []).map((item, index) => <p key={index}><strong>{item.tension}:</strong> {item.why_it_matters} {item.question}</p>)}
        <h4>Deine nächsten Schritte</h4><ol>{(synthesis.next_steps ?? []).map((item: string, index: number) => <li key={index}>{item}</li>)}</ol>
        <p className="ikigai-hint">Einschätzungssicherheit: {synthesis.confidence}. Diese Auswertung ist eine Arbeitshypothese auf Basis deiner Antworten, keine Diagnose oder endgültige Berufszuweisung.</p>
      </div>}
    </section>}

    <p className="ikigai-disclaimer">Ikigai dient hier als Reflexionsmodell, nicht als Diagnose oder objektiver Eignungstest. Deine Angaben bestimmen nicht automatisch, welche Berufe dir offenstehen.</p>
  </main>;
}
