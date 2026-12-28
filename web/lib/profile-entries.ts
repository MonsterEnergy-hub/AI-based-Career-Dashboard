// Stationen, Kompetenzen und Sprachen als Text bearbeiten, für Profil und Fragebogen.
export type Entry = string | Record<string, unknown>;

/** Eine Zeile pro Eintrag, gleich zusammengesetzt wie im Programmkern (profile_import.text_of). */
const show = (entry: Entry) => {
  if (typeof entry === "string") return entry.replace(/\s+/g, " ").trim();
  const name = [entry.title ?? entry.qualification ?? entry.name, entry.employer ?? entry.institution].filter(Boolean).join(", ");
  return String(entry.description || (entry.period ? `${name} (${entry.period})` : name)).replace(/\s+/g, " ").trim();
};
export const lines = (entries: Entry[] = []) => entries.map(show).filter(Boolean).join("\n");
export const commas = (entries: Entry[] = []) => entries.map(show).filter(Boolean).join(", ");
export const split = (text: string, by: RegExp = /[,;\n]/) => text.split(by).map((item) => item.trim()).filter(Boolean);
/** Unveränderte Einträge behalten ihre Einzelheiten, etwa Firma und Zeitraum aus dem Lebenslauf. */
const merge = (parts: string[], before: Entry[] = []): Entry[] => parts.map((part) => before.find((entry) => show(entry) === part) ?? part);
export const stations = (text: string, before?: Entry[]) => merge(split(text, /\n/), before).map((entry) => typeof entry === "string" ? { description: entry } : entry);
export const names = (text: string, before: Entry[] = []) => text === commas(before) ? before : merge(split(text), before);
