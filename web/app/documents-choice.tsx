"use client";

import { apiRequest } from "../lib/api";

export const saveDocumentsChoice = (provider: string, auto: boolean) => apiRequest<{ reads_documents: boolean }>(`/providers/${provider}/documents`, {
  method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ auto }),
});

const OPTIONS = [
  { auto: true, title: "Alles automatisch lesen", detail: "Lebenslauf, Zeugnis, Zertifikat oder Website hinzufügen genügt, die KI liest sofort mit. Name, Adresse und Kontaktdaten entfernt CareerOS vorher, soweit es sie erkennt. Eine Vorschau gibt es nicht." },
  { auto: false, title: "Nur ausgewählte Unterlagen", detail: "CareerOS liest auf deinem Computer. Die KI liest nur, was du ihr einzeln gibst. Den Text prüfst du vorher." },
];

/** Darf diese KI neue Unterlagen von selbst lesen? Ins Profil kommt in beiden Fällen nur, was der Nutzer prüft. */
export default function DocumentsChoice({ provider, auto, disabled, onChange }: { provider: string; auto: boolean | null; disabled?: boolean; onChange: (auto: boolean) => void }) {
  return <fieldset className="documents-choice" disabled={disabled}>
    <legend>Was darf die KI von deinen Unterlagen lesen?</legend>
    {OPTIONS.map((option) => <label key={String(option.auto)}>
      <input type="radio" name={`unterlagen-${provider}`} checked={auto === option.auto} onChange={() => onChange(option.auto)}/>
      <span><strong>{option.title}</strong><small>{option.detail}</small></span>
    </label>)}
  </fieldset>;
}
