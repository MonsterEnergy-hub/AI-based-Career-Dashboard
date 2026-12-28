"use client";

import { useEffect, useState } from "react";
import { language, setLanguage, t } from "../lib/i18n";

/** Zeigt die Seite erst im Browser an: Erst dort ist die gewählte Sprache bekannt. */
export function LanguageGate({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    document.documentElement.lang = language;
    document.title = t(document.title);
    setReady(true);
  }, []);
  return ready ? children : null;
}

export function LanguageSwitch() {
  return <div className="language-switch" role="group" aria-label="Sprache">
    {(["de", "en"] as const).map((item) => <button key={item} type="button" lang={item} translate="no" aria-pressed={language === item}
      onClick={() => { if (item !== language) setLanguage(item); }}>{item === "de" ? "Deutsch" : "English"}</button>)}
  </div>;
}
