"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { apiRequest } from "../../lib/api";
import { t } from "../../lib/i18n";
import { demographics, questions } from "../../lib/ikigai-questions";
import { answerText, isAnswered, readShortAnswers } from "../../lib/ikigai-short";
import "./ikigai.css";

type Data = Record<string, unknown>;
type Profile = Data & { ikigai?: Data | null; preferences?: Data };
type Section = { title: string; lines: string[] };

const PERSPECTIVES: [string, string][] = [
  ["love", "Was dich begeistert"], ["good_at", "Was du gut kannst"],
  ["world_needs", "Was die Welt braucht"], ["paid_for", "Wofür du bezahlt werden kannst"],
];
const MARKER = "careeros_ikigai";

const record = (value: unknown): Data => (value && typeof value === "object" && !Array.isArray(value) ? value as Data : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string => (typeof value === "string" ? value.trim() : Array.isArray(value) ? value.map(text).filter(Boolean).join(", ") : "");
const lines = (value: unknown): string[] => list(value).map(text).filter(Boolean);
const labeled = (pairs: [string, unknown][]): string[] => pairs.filter(([, value]) => text(value)).map(([label, value]) => `${t(label)}: ${text(value)}`);

function sections(ikigai: Data): Section[] {
  const result = record(record(ikigai.synthesis).result);
  const interview = record(ikigai.interview);
  const perspectives = record(result.four_perspectives);
  const answers = record(interview.answers);
  const context = record(interview.demographics);
  const all: Section[] = [
    { title: "Zusammenfassung", lines: [text(result.executive_summary)].filter(Boolean) },
    { title: "Die vier Perspektiven", lines: labeled(PERSPECTIVES.map(([key, label]) => [label, perspectives[key] || ikigai[key]])) },
    { title: "Wiederkehrende Muster", lines: list(result.recurring_patterns).map(record).flatMap((row) => labeled([["Muster", row.pattern], ["Beleg", row.evidence], ["Deutung", row.interpretation]])) },
    { title: "Spannungen und offene Fragen", lines: list(result.tensions_and_questions).map(record).flatMap((row) => labeled([["Spannung", row.tension], ["Warum wichtig", row.why_it_matters], ["Frage", row.question]])) },
    { title: "Berufsrichtungen", lines: list(result.career_directions).map(record).flatMap((row) => labeled([
      ["Richtung", row.title], ["Begründung", row.rationale], ["Rollen", row.role_examples], ["Branchen", row.industries],
      ["Passt, weil", row.fit_signals], ["Noch offen", row.gaps_and_uncertainties], ["30-Tage-Versuch", row["30_day_experiment"]]])) },
    { title: "Arbeitsumfeld", lines: lines(result.work_environment) },
    { title: "Unverzichtbar", lines: lines(result.non_negotiables) },
    { title: "Nächste Schritte", lines: lines(result.next_steps) },
    { title: "Frühere Antworten aus dem Karriereprofil", lines: labeled([["Was du liebst", ikigai.what_i_love], ["Worin du gut bist", ikigai.what_i_am_good_at], ["Was die Welt braucht", ikigai.what_world_needs], ["Wofür du bezahlt wirst", ikigai.what_can_be_paid_for]]) },
    { title: "Rahmenbedingungen", lines: labeled(demographics.map((item) => [item.label, context[item.key]])) },
    { title: "Deine Antworten in der Kurzform", lines: Object.values(readShortAnswers(record(interview.short).answers)).filter(isAnswered).map((answer) => `${t(answer.question)}\n${answerText({ ...answer, choices: answer.choices.map(t) })}`) },
    { title: "Deine Antworten in der Langform", lines: questions.flatMap((question, index) => {
      const answer = text(answers["q" + String(index + 1).padStart(2, "0")]);
      return answer ? [`${index + 1}. ${t(question.prompt)}\n${answer}`] : [];
    }) },
  ];
  return all.filter((section) => section.lines.length);
}

export default function IkigaiView() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState("");
  const [incoming, setIncoming] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiRequest<Profile | null>("/profile").then(setProfile)
      .catch((error: unknown) => setNotice(error instanceof Error ? error.message : "Profil konnte nicht geladen werden."))
      .finally(() => setLoaded(true));
  }, []);

  const ikigai = record(profile?.ikigai);
  const content = sections(ikigai);
  const readable = t("Mein Ikigai") + "\n\n" + content.map((section) => t(section.title).toUpperCase() + "\n" + section.lines.join("\n")).join("\n\n");
  const transfer = JSON.stringify({ [MARKER]: 1, ikigai });

  async function copy(value: string, message: string) {
    try { await navigator.clipboard.writeText(value); setNotice(message); }
    catch { setNotice("Kopieren hat nicht geklappt. Markiere den Text und kopiere ihn selbst."); }
  }

  async function load() {
    let next: Data;
    try {
      if (incoming.length > 500_000) throw new Error();
      const parsed = record(JSON.parse(incoming));
      next = record(parsed.ikigai);
      if (parsed[MARKER] !== 1 || !sections(next).length) throw new Error();
    } catch {
      setNotice("Das ist kein CareerOS-Ikigai. Nutze im anderen CareerOS «Für neues CareerOS kopieren».");
      return;
    }
    if (content.length && !window.confirm(t("Dein vorhandenes Ikigai wird ersetzt. Weiter?"))) return;
    setBusy(true);
    try {
      // Nur das Ikigai ersetzen; alle anderen Profilfelder bleiben, wie sie sind.
      const saved = await apiRequest<Profile>("/profile", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...(profile ?? {}), ikigai: next, change_note: "Ikigai eingefügt" }),
      }, { timeoutMs: 20_000 });
      setProfile(saved); setIncoming("");
      setNotice("Ikigai übernommen. Gib dein Profil im Chat neu frei.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Speichern fehlgeschlagen."); }
    finally { setBusy(false); }
  }

  async function remove() {
    if (!window.confirm(t("Alle Antworten und die Auswertung endgültig löschen, auch aus früheren Profilversionen?"))) return;
    setBusy(true);
    try {
      await apiRequest("/ikigai", { method: "DELETE" });
      setProfile(await apiRequest<Profile | null>("/profile")); setNotice("Ikigai gelöscht.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Löschen fehlgeschlagen."); }
    finally { setBusy(false); }
  }

  return <main className="ikigai-view">
    <div className="actions"><Link href="/">Zurück zum Dashboard</Link><Link href="/ikigai-interview">{content.length ? "Antworten ändern" : "Fragebogen starten"}</Link>{content.length > 0 && <><Link href="/ikigai-interview?neu=1">Neu ausfüllen</Link><button type="button" disabled={busy} onClick={() => void remove()}>Löschen</button></>}</div>
    <h1>Dein Ikigai im Detail</h1>
    <div className="actions">
      <button type="button" disabled={!content.length} onClick={() => void copy(readable, "Als Text kopiert.")}>Als Text kopieren</button>
      <button type="button" disabled={!content.length} onClick={() => void copy(transfer, "Kopiert. Füge es im neuen CareerOS unten auf dieser Seite ein.")}>Für neues CareerOS kopieren</button>
      <span role="status">{notice}</span>
    </div>
    {content.length > 0 && <p>Die Kopie enthält deine persönlichen Antworten. Füge sie nur dort ein, wo du ihnen vertraust.</p>}
    {loaded && !content.length && <section><p>Noch leer. Starte den Fragebogen oder füge unten ein kopiertes Ikigai ein.</p></section>}
    {content.map((section) => <section key={section.title}><h2>{section.title}</h2>
      {section.lines.map((line, index) => <p key={index}>{line}</p>)}</section>)}
    <section>
      <details open={loaded && !content.length}><summary>Ikigai aus einem anderen CareerOS einfügen</summary>
        <p>Füge hier ein, was du mit «Für neues CareerOS kopieren» kopiert hast.</p>
        <textarea aria-label="Kopiertes Ikigai" value={incoming} onChange={(event) => setIncoming(event.target.value)}/>
        <div className="actions"><button type="button" disabled={!loaded || busy || !incoming.trim()} onClick={() => void load()}>Übernehmen</button></div>
      </details>
    </section>
  </main>;
}
