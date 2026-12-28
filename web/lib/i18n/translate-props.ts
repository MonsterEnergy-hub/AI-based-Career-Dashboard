import { language, t } from "./index";

const ATTRIBUTES = ["title", "aria-label", "placeholder", "alt"] as const;
const child = (value: unknown): unknown => typeof value === "string" ? t(value) : value;

/** Übersetzt sichtbare Texte eines Elements, nie `value` oder andere Daten. */
export function translateProps<P>(props: P): P {
  if (language === "de" || !props || typeof props !== "object") return props;
  const next = { ...props } as Record<string, unknown>;
  if (next.translate === "no") return props;
  for (const name of ATTRIBUTES) if (typeof next[name] === "string") next[name] = t(next[name] as string);
  if (Array.isArray(next.children)) next.children = next.children.map(child);
  else if (typeof next.children === "string") next.children = t(next.children);
  return next as P;
}
