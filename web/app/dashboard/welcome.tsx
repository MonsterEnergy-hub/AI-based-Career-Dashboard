"use client";

import { useEffect, useRef, useState } from "react";
import AiConnect from "../ai-connect";
import { LanguageSwitch } from "../language";

export const WELCOME_SEEN = "careeros-welcome-seen";

/** Erscheint einmal beim ersten Öffnen. Auch «Später» gilt als gesehen. */
export default function Welcome({ onConnected }: { onConnected: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    try { if (localStorage.getItem(WELCOME_SEEN)) return; } catch { return; }
    if (!dialog.current?.open) { dialog.current?.showModal(); document.getElementById("welcome-title")?.focus(); }
  }, []);
  function remember() {
    try { localStorage.setItem(WELCOME_SEEN, "1"); } catch { /* dann erscheint es nochmals */ }
  }

  return <dialog ref={dialog} className="dash-dialog welcome" aria-labelledby="welcome-title" onClose={remember}>
    <LanguageSwitch/>
    <h2 id="welcome-title" tabIndex={-1}>Schön, dass du da bist.</h2>
    <p>Du suchst nicht irgendeinen Job, sondern den, der zu dir passt, und genau dabei hilft dir CareerOS. Erzähl in deinem Tempo, was dir wichtig ist und was du gut kannst. Daraus werden Suchbegriffe, und eine KI deiner Wahl findet Stellen und erklärt dir, warum sie passen könnten. CareerOS kennt nur, was du selbst eingibst oder hochlädst, und dein Profil geht erst nach deinem Ja an die KI. Was daraus wird, entscheidest immer du.</p>
    <h3>Welche KI hilft dir, und was darf sie lesen?</h3>
    <p>Das legst du fest, bevor du dein Ikigai ausfüllst. Ändern kannst du es jederzeit in den Einstellungen.</p>
    <AiConnect onConnected={() => { setConnected(true); onConnected(); }}/>
    <form method="dialog" className="button-row">
      {!connected && <span className="welcome-later">Bis dahin liest keine KI mit. Du kannst das am Ende des Fragebogens oder in den Einstellungen nachholen.</span>}
      <button type="submit" className={connected ? "dash-primary" : undefined}>{connected ? "Los geht’s" : "Später"}</button>
    </form>
  </dialog>;
}
