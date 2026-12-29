"use client";
import { FormEvent, useEffect, useState } from "react";
import { apiRequest } from "../../../lib/api";
import { t } from "../../../lib/i18n";
import { errorText, json } from "../../dashboard/types";

type Company = { name: string; career_url: string };
type Answer = { companies: Company[] };
const EMPTY: Company = { name: "", career_url: "" };

/** Firmen, die jede Stellensuche einzeln prüft. */
export default function Wishes() {
  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [entry, setEntry] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useEffect(() => { apiRequest<Answer>("/assistant/wish-companies").then((row) => setCompanies(row.companies)).catch((reason: unknown) => setError(errorText(reason, "Die Wunschfirmen konnten nicht geladen werden."))); }, []);

  async function save(next: Company[]) {
    setBusy(true); setError(""); setMessage("");
    try { setCompanies((await apiRequest<Answer>("/assistant/wish-companies", json("PUT", { companies: next }))).companies); setMessage("Gespeichert. Gilt ab der nächsten Suche."); return true; }
    catch (reason) { setError(errorText(reason, "Das hat nicht geklappt.")); return false; }
    finally { setBusy(false); }
  }
  /** Mehrere Namen auf einmal, durch Komma getrennt; der Link gehört nur zu einer einzelnen Firma. */
  async function add(event: FormEvent) {
    event.preventDefault();
    const names = entry.name.split(",").map((name) => name.trim()).filter(Boolean);
    const added = names.map((name) => ({ name, career_url: names.length === 1 ? entry.career_url.trim() : "" }));
    if (added.length && await save([...(companies ?? []), ...added])) setEntry(EMPTY);
  }

  return <section className="dash-card rules" aria-labelledby="wishes-title">
    <h2 id="wishes-title">Deine Wunschfirmen</h2>
    <p className="dash-muted">Wo würdest du gerne arbeiten? Jede Suche mit deinem Profil prüft bis zu 6 dieser Firmen einzeln, die übrigen kommen beim nächsten Mal dran. Die Namen gehen dabei an die KI.</p>
    {companies && companies.length > 0 && <ul className="wish-list">{companies.map((company) => <li key={company.name}><span translate="no">{company.name}</span>
      <button type="button" className="dash-secondary" disabled={busy} aria-label={t(`«${company.name}» entfernen`)} onClick={() => void save(companies.filter((row) => row !== company))}>×</button></li>)}</ul>}
    <form className="rule-form" onSubmit={(event) => void add(event)}>
      <label>Firma, auch mehrere mit Komma<input required value={entry.name} onChange={(event) => setEntry({ ...entry, name: event.target.value })} placeholder="z. B. Beispiel AG, Muster GmbH"/></label>
      <label>Link zur Karriereseite (freiwillig)<input type="url" value={entry.career_url} onChange={(event) => setEntry({ ...entry, career_url: event.target.value })} placeholder="https://"/></label>
      <div className="button-row"><button className="dash-primary" disabled={busy || !companies}>Hinzufügen</button></div>
    </form>
    {message && <p className="dash-notice" role="status">{message}</p>}{error && <p className="dash-error" role="alert">{error}</p>}
  </section>;
}
