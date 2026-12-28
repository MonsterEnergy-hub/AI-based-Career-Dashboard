"use client";

import { useRef } from "react";
import Link from "next/link";
import { Info as InfoIcon } from "lucide-react";

const TOPICS = {
  ikigai: { title: "Ikigai", what: "Deine Antworten darauf, was dich begeistert, was du kannst, was die Welt braucht und wofür man dich bezahlt.", why: "Daraus entstehen Suchbegriffe, und die KI kann Stellen besser einschätzen.", where: "Zahnrad unter «Ikigai»: neu ausfüllen, ändern, kopieren oder löschen.", href: "/ikigai", link: "Detailansicht öffnen" },
  prompt: { title: "Master-Prompt", what: "Deine Suchregeln in Worten, je eine Fassung für Stellen, Weiterbildungen und Lebenslauf. Sie gehen bei jeder Suche automatisch an die KI.", why: "So musst du nicht jedes Mal erklären, was du suchst und was nicht.", where: "Im Block «Master-Prompt» den Text bearbeiten, oder Zahnrad → «Ändern» und «Regel ergänzen».", href: "", link: "" },
  chat: { title: "KI-Chat", what: "Das Gespräch mit Claude oder ChatGPT über dein eigenes Abo.", why: "Unter «Stellen» entstehen Stellenkarten mit Score, unter «Weiterbildungen» passende Kurse zu deinem Ikigai und deinen Zielstellen. Unter «Chat» stellst du Rückfragen.", where: "Anbieter und Modell wählst du direkt darunter. Die Verbindung richtest du unter «Alle Einstellungen» ein.", href: "/einstellungen", link: "Alle Einstellungen öffnen" },
  ticker: { title: "Life Ticker", what: "Der Stand deiner Bewerbungen in vier Gruppen.", why: "Du siehst, wo du im Rennen bist und wann du dich wieder melden solltest.", where: "Die Gruppe wählst du direkt bei der Stelle.", href: "/jobs", link: "Alle Stellen ansehen" },
  user: { title: "Benutzer", what: "Dein Profil, dein Lebenslauf, deine Unterlagen und die Einstellungen der Suche.", why: "Je genauer diese Angaben sind, desto besser passt die Suche.", where: "Über die Einträge darunter.", href: "/einstellungen", link: "Alle Einstellungen öffnen" },
} as const;

export default function Info({ topic, as: Heading = "h2", id }: { topic: keyof typeof TOPICS; as?: "h2" | "h3"; id?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const item = TOPICS[topic];
  const title = topic === "ikigai" && Heading === "h2" ? "Dein Ikigai" : item.title;
  return <>
    <Heading id={id}><button type="button" className="info-title" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>{title}<InfoIcon size={16} aria-hidden="true"/></button></Heading>
    <dialog ref={dialog} className="dash-dialog" aria-label={item.title + " erklärt"}>
      <h3>{item.title}</h3>
      <p><strong>Was ist das?</strong> {item.what}</p>
      <p><strong>Wozu?</strong> {item.why}</p>
      <p><strong>Wo ändern?</strong> {item.where}</p>
      <form method="dialog" className="button-row">{item.href && <Link href={item.href}>{item.link}</Link>}<button type="submit" className="dash-primary">Verstanden</button></form>
    </dialog>
  </>;
}
