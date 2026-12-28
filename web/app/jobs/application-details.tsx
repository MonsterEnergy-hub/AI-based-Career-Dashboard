"use client";
import { useState } from "react";
import { apiRequest } from "../../lib/api";
import { locale } from "../../lib/i18n";
import { errorText, json, labelOf, type Application } from "../dashboard/types";

type Event = { id: string; to_status: string; note: string | null; created_at: string };

const pad = (part: number) => String(part).padStart(2, "0");
const dateInput = (value: string | null) => { if (!value) return ""; const date = new Date(value); return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate()); };
const toIso = (value: string) => value ? new Date(value + "T12:00:00").toISOString() : null;
const show = (value: string) => new Date(value).toLocaleDateString(locale);

/** Zugeklappt unter einer abgelegten Stelle: Nachfassen, Notizen, Kontakt und Verlauf. */
export default function ApplicationDetails({ application, onChange }: { application: Application; onChange: (updated: Application) => void }) {
  const [draft, setDraft] = useState({ notes: application.notes ?? "", contact_name: application.contact_name ?? "", contact_role: application.contact_role ?? "", contact_email: application.contact_email ?? "" });
  const [due, setDue] = useState(dateInput(application.follow_up_at));
  const [done, setDone] = useState({ note: "", next: "" });
  const [events, setEvents] = useState<Event[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const contact = application.status === "Zu kontaktieren";
  const field = (key: keyof typeof draft) => ({ value: draft[key], onChange: (event: { target: { value: string } }) => setDraft((old) => ({ ...old, [key]: event.target.value })) });

  async function loadEvents() {
    try { setEvents(await apiRequest<Event[]>("/applications/" + application.id + "/events")); }
    catch (reason) { setError(errorText(reason, "Verlauf konnte nicht geladen werden.")); }
  }
  async function send(path: string, init: RequestInit, success: string) {
    setBusy(true); setError(""); setMessage("");
    try {
      const updated = await apiRequest<Application>("/applications/" + application.id + path, init);
      setDue(dateInput(updated.follow_up_at)); setMessage(success); onChange(updated); await loadEvents();
    } catch (reason) { setError(errorText(reason, "Änderungen konnten nicht gespeichert werden.")); }
    finally { setBusy(false); }
  }
  // Den Termin nur mitsenden, wenn er geändert wurde: Er bestimmt, wann CareerOS erinnert.
  const save = () => send("", json("PATCH", {
    ...Object.fromEntries(Object.entries(draft).map(([key, value]) => [key, value.trim() || null])),
    ...(due !== dateInput(application.follow_up_at) ? { follow_up_at: toIso(due) } : {}),
  }), "Gespeichert.");
  const complete = () => send("/follow-up/complete", json("POST", { note: done.note.trim() || null, next_follow_up_at: toIso(done.next) }), "Nachfassen erledigt.");

  return <>
    {contact && <div className="rule-form">
      <strong>Jetzt nachfassen</strong>
      <label>Was ist passiert?<textarea rows={2} value={done.note} onChange={(event) => setDone({ ...done, note: event.target.value })} placeholder="z. B. HR telefonisch erreicht, Rückmeldung nächste Woche …"/></label>
      <label>Wieder nachfassen am (freiwillig)<input type="date" value={done.next} onChange={(event) => setDone({ ...done, next: event.target.value })}/></label>
      <p className="dash-muted">Danach steht die Stelle wieder unter «Im Rennen». Ohne Datum erinnert dich CareerOS nicht mehr.</p>
      <button type="button" className="dash-primary" disabled={busy} onClick={() => void complete()}>Erledigt</button>
    </div>}
    <details className="job-more" onToggle={(event) => { if (event.currentTarget.open && !events) void loadEvents(); }}><summary>Notizen, Kontakt und Verlauf</summary>
      <div className="rule-form">
        <label>Notizen<textarea rows={3} {...field("notes")} placeholder="Gesprächsnotizen, offene Fragen, nächste Schritte …"/></label>
        <label>Kontaktperson<input {...field("contact_name")} placeholder="Name"/></label>
        <label>Funktion<input {...field("contact_role")} placeholder="z. B. Recruiting"/></label>
        <label>E-Mail<input type="email" {...field("contact_email")} placeholder="kontakt@unternehmen.ch"/></label>
        {!contact && <label>Nachfassen am<input type="date" value={due} onChange={(event) => setDue(event.target.value)}/></label>}
        <button type="button" className="dash-primary" disabled={busy} onClick={() => void save()}>Speichern</button>
      </div>
      {application.applied_at && <p>{"Beworben am " + show(application.applied_at)}</p>}
      {application.last_follow_up_at && <p>{"Zuletzt nachgefasst am " + show(application.last_follow_up_at)}</p>}
      {events && <ol className="job-history">{events.map((item) => <li key={item.id}><strong>{labelOf(item.to_status)}</strong> <span className="dash-muted">{new Date(item.created_at).toLocaleString(locale)}</span>{item.note && <p>{item.note}</p>}</li>)}</ol>}
    </details>
    {message && <p className="dash-notice" role="status">{message}</p>}
    {error && <p className="dash-error" role="alert">{error}</p>}
  </>;
}
