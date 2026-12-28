// Oberfläche auf Deutsch und Englisch. Im Code stehen die deutschen Texte; die JSX-Laufzeit nebenan
// übersetzt sie erst beim Anzeigen. Gespeicherte Werte, Vergleiche und Eingaben bleiben dadurch unverändert.
import en from "./en.json";

export type Language = "de" | "en";
const STORAGE = "careeros-language";

function initial(): Language {
  if (typeof window === "undefined") return "de";
  try {
    const saved = localStorage.getItem(STORAGE);
    if (saved === "de" || saved === "en") return saved;
  } catch { /* dann entscheidet der Browser */ }
  return navigator.language.toLowerCase().startsWith("de") ? "de" : "en";
}

export const language: Language = initial();
export const locale = language === "en" ? "en-GB" : "de-CH";

/** Neu laden, damit auch Texte vom Programmkern in der neuen Sprache kommen. */
export function setLanguage(next: Language) {
  try { localStorage.setItem(STORAGE, next); } catch { return; }
  window.location.reload();
}

const exact = new Map(Object.entries(en));
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Einträge mit {0}, {1} … gelten für Texte mit eingesetzten Werten.
const patterns = Object.entries(en).filter(([key]) => /\{\d\}/.test(key)).map(([key, value]) => ({
  match: new RegExp("^" + key.split(/\{\d\}/).map(escaped).join("([\\s\\S]*?)") + "$"), value,
}));
const cache = new Map<string, string>();

function lookup(text: string): string {
  const found = exact.get(text);
  if (found !== undefined) return found;
  if (text.length > 700) return text;
  for (const { match, value } of patterns) {
    const parts = match.exec(text);
    if (parts) return value.replace(/\{(\d)\}/g, (_, index: string) => { const part = parts[Number(index) + 1] ?? ""; return exact.get(part) ?? part; });
  }
  return text;
}

/** Deutscher Text in der gewählten Sprache. Unbekanntes, etwa eigene Eingaben, bleibt, wie es ist. */
export function t(text: string): string {
  if (language === "de") return text;
  const core = text.trim();
  if (!core) return text;
  let result = cache.get(core);
  if (result === undefined) {
    result = lookup(core.replace(/\s+/g, " ")) ;
    if (result === core.replace(/\s+/g, " ")) result = core;
    if (cache.size > 3000) cache.clear();
    cache.set(core, result);
  }
  return text.replace(core, () => result);
}
