"use client";
import { useRef, useState } from "react";
import Info from "./info";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Copy, Check } from "lucide-react";
import { progressOf, shortQuestions } from "../../lib/ikigai-short";
import { questions } from "../../lib/ikigai-questions";
import { t } from "../../lib/i18n";
import type { Profile } from "./types";

const FIELDS = [
  { key: "love", legacy: "enjoy", label: "Was dich begeistert", x: 130, y: 78, tx: 130, ty: 42 },
  { key: "good_at", legacy: "strengths", label: "Was du gut kannst", x: 88, y: 120, tx: 50, ty: 122 },
  { key: "world_needs", legacy: "world_needs", label: "Was die Welt braucht", x: 172, y: 120, tx: 210, ty: 122 },
  { key: "paid_for", legacy: "paid_for", label: "Wofür du bezahlt wirst", x: 130, y: 162, tx: 130, ty: 206 },
] as const;
type Key = typeof FIELDS[number]["key"];

const BOARDS = [
  { name: "LinkedIn", url: (q: string, l: string) => `https://www.linkedin.com/jobs/search/?keywords=${q}&location=${l}` },
  { name: "Xing", url: (q: string, l: string) => `https://www.xing.com/jobs/search?keywords=${q}&location=${l}` },
  { name: "Indeed", url: (q: string, l: string) => `https://ch.indeed.com/jobs?q=${q}&l=${l}` },
  { name: "jobs.ch", url: (q: string, l: string) => `https://www.jobs.ch/de/stellenangebote/?term=${q}&location=${l}` },
];

function asText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.filter((item) => typeof item === "string").join(", ");
  return "";
}

export default function IkigaiPanel({ profile, ready, terms, location }: { profile: Profile | null; ready: boolean; terms: string[]; location: string }) {
  const [selected, setSelected] = useState<Key>("love");
  const [copied, setCopied] = useState("");
  const router = useRouter();
  const intro = useRef<HTMLDialogElement>(null);
  const result = profile?.ikigai?.synthesis?.result;
  const state = progressOf(profile?.ikigai?.interview);
  const answers = state.form === "short" ? state.shortCount : state.longCount;
  const total = state.form === "short" ? shortQuestions.length : questions.length;
  const texts = Object.fromEntries(FIELDS.map((field) => [field.key, asText(result?.four_perspectives?.[field.key]) || asText(profile?.ikigai?.[field.legacy])]));
  const filled = Object.values(texts).some(Boolean);
  const active = FIELDS.find((field) => field.key === selected) ?? FIELDS[0];

  // Solange das Ikigai fehlt, lädt der ganze Block zum Ausfüllen ein.
  const invite = ready && !filled && !state.done;
  const open = () => { if (invite) intro.current?.showModal(); else router.push("/ikigai"); };

  async function copy(term: string) {
    try { await navigator.clipboard.writeText(term); setCopied(term); setTimeout(() => setCopied(""), 1600); }
    catch { setCopied(""); }
  }

  return <section className={"dash-card ikigai-card" + (filled ? "" : " is-empty") + (invite ? " invite" : "")} aria-labelledby="ikigai-title"
    onClick={(event) => { if (invite && !(event.target as HTMLElement).closest("a, button, dialog")) open(); }}>
    {invite && <div className="invite-track"><button type="button" className="invite-banner" onClick={open}>
      {answers > 0 ? `Schon ${answers} von ${total} beantwortet. Mach weiter, dann suche ich gezielter für dich.` : "Erzähl mir, wer du bist. Dann suche ich gezielter für dich."} <ArrowRight size={16} aria-hidden="true"/>
    </button></div>}
    <svg className="ikigai-figure" viewBox="0 0 260 240" role="link" tabIndex={0} aria-label="Dein Ikigai in der Detailansicht öffnen"
      onClick={(event) => { event.stopPropagation(); open(); }} onKeyDown={(event) => { if (event.key === "Enter") open(); }}>
      {FIELDS.map((field) => <circle key={field.key} cx={field.x} cy={field.y} r="68" className={"petal petal-" + field.key + (filled && selected === field.key ? " selected" : "")}/>)}
      {FIELDS.map((field) => <text key={field.key} x={field.tx} y={field.ty} textAnchor="middle" className="petal-label">
        {t(field.label).split(" ").reduce<string[]>((lines, word) => {
          const last = lines[lines.length - 1];
          if (last && (last + " " + word).length <= 11) lines[lines.length - 1] = last + " " + word; else lines.push(word);
          return lines;
        }, []).map((line, index, all) => <tspan key={line} x={field.tx} dy={index ? 12 : -(all.length - 1) * 6 + 3}>{line}</tspan>)}
      </text>)}
      <text x="130" y="124" textAnchor="middle" className="ikigai-core">Ikigai</text>
    </svg>
    <div className="ikigai-detail">
      <Info topic="ikigai" id="ikigai-title"/>
      {!invite && <Link href="/ikigai" className="ikigai-more">Alles ansehen und kopieren</Link>}
      {filled ? <>
        <div className="ikigai-tabs" role="group" aria-label="Perspektive wählen">{FIELDS.map((field) => <button key={field.key} type="button" aria-pressed={selected === field.key} onClick={() => setSelected(field.key)}><i className={"dot dot-" + field.key}/>{field.label}</button>)}</div>
        <p className="ikigai-text">{texts[active.key] || "Zu dieser Perspektive gibt es noch keine Auswertung."}</p>
      </> : answers > 0 ? <>
        <p className="ikigai-text">{state.done ? "Fragebogen ausgefüllt." : `${answers} von ${total} Fragen beantwortet.`} {state.done ? "Starte jetzt die Auswertung, damit dein Ikigai hier erscheint." : "Du kannst dort weitermachen, wo du aufgehört hast."}</p>
        <Link href="/ikigai-interview" className="dash-primary">{state.done ? "Auswertung starten" : "Fragebogen fortsetzen"} <ArrowRight size={16}/></Link>
      </> : <>
        <p className="ikigai-text">Noch leer. Beantworte 12 Fragen zum Ankreuzen oder 50 offene Fragen zu Interessen, Stärken und Rahmenbedingungen. Daraus entstehen dein Ikigai und passende Suchbegriffe.</p>
        <button type="button" className="dash-primary" onClick={open}>Fragebogen starten <ArrowRight size={16}/></button>
      </>}
    </div>
    <div className="ikigai-terms">
      <h3>Suchbegriffe{location ? " für " + location : ""}</h3>
      {terms.length === 0 ? <p className="dash-muted">Erscheinen nach der Auswertung deines Ikigai.</p> : <ul>{terms.map((term) => <li key={term}>
        <button type="button" className="term-copy" onClick={() => void copy(term)} aria-label={term + " kopieren"}><span>{term}</span>{copied === term ? <Check size={15}/> : <Copy size={15}/>}</button>
        <span className="term-links">{BOARDS.map((board) => <a key={board.name} href={board.url(encodeURIComponent(term), encodeURIComponent(location))} target="_blank" rel="noreferrer">{board.name}</a>)}</span>
      </li>)}</ul>}
      <span className="sr-only" role="status">{copied ? copied + " kopiert" : ""}</span>
    </div>
    <dialog ref={intro} className="dash-dialog" aria-labelledby="ikigai-intro-title">
      <h3 id="ikigai-intro-title">Denk daran: Ikigai ist eine Philosophie, kein wissenschaftlicher Fragebogen.</h3>
      <p>Die Fragen helfen dir beim Nachdenken. Länger zu überlegen ist völlig in Ordnung. Es gibt keine richtigen oder falschen Antworten, und du kannst später weitermachen.</p>
      <div className="intro-forms">
        <div><strong>Kurzform</strong><span>{shortQuestions.length} Fragen zum Ankreuzen, in wenigen Minuten gemacht</span><Link href="/ikigai-interview?form=kurz" className="dash-primary">{state.shortCount ? "Weitermachen" : "Beginnen"} <ArrowRight size={16}/></Link></div>
        <div><strong>Langform</strong><span>{questions.length} offene Fragen, für ein genaueres Bild</span><Link href="/ikigai-interview?form=lang" className="dash-primary">{state.longCount ? "Weitermachen" : "Beginnen"} <ArrowRight size={16}/></Link></div>
      </div>
      <p className="dash-muted">Du kannst jederzeit wechseln und die Langform auch nach der Kurzform ausfüllen.</p>
      <form method="dialog" className="button-row"><Link href="/ikigai">Vorhandenes Ikigai einfügen</Link><button type="submit">Schliessen</button></form>
    </dialog>
  </section>;
}
