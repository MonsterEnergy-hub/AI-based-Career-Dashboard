import { apiRequest } from "../../lib/api";

export type Synthesis = {
  executive_summary?: string;
  four_perspectives?: Record<string, string>;
  career_directions?: { title?: string }[];
};
export type Profile = {
  full_name?: string | null;
  ikigai?: ({
    interview?: { answers?: Record<string, string>; completed?: boolean; short?: { completed?: boolean } } & Record<string, unknown>;
    synthesis?: { result?: Synthesis | null } | null;
  } & Record<string, unknown>) | null;
};
export type Job = {
  id: string; title: string; location: string | null; employment_percent: string | null; work_model: string | null;
  description: string | null; original_url: string; source_name: string; verification_status: string;
  ai_fit_details?: { circles?: Record<string, string> } | null;
  ai_fit_score: number | null; ai_fit_rationale: string | null; user_rating: number | null; discovered_at: string;
  company: { name: string; description?: string | null };
};
export type Training = {
  id: string; title: string; provider: string; url: string; degree: string | null; summary: string | null; gap: string | null;
  duration: string | null; workload: string | null; cost: string | null; start: string | null; location: string | null;
  score: number; reason: string | null; status: "neu" | "gemerkt" | "ausgeblendet"; user_rating: number | null;
};
export type Application = {
  id: string; job_id: string; status: string; applied_at: string | null; follow_up_at: string | null;
  follow_up_anchor_at: string | null; last_follow_up_at: string | null; notes: string | null;
  contact_name: string | null; contact_role: string | null; contact_email: string | null; job: Job;
};
export type Range = { score_min: number; score_max: number; rating_min: number; rating_max: number };
/** Hier merkt sich der Browser, welche Kurzfassung geprüft ist. */
export const APPROVAL = "careeros-profile-approval";
export type ChatStatus = { connected: boolean; approved: boolean };
export type Prompt = { id: string; platform: string; version: number; prompt_text: string; created_at: string };

/** Überall gleiche Bezeichnungen und die dazugehörigen gespeicherten Statuswerte. */
export const CATEGORIES = [
  { label: "Interessiert", status: "Speichern", empty: "Lege eine Stelle hier ab, um sie dir zu merken." },
  { label: "Im Rennen", status: "Im Rennen", empty: "Hier stehen Stellen, auf die du dich beworben hast." },
  { label: "Kontakt", status: "Zu kontaktieren", empty: "Eine Woche nach der Bewerbung erscheint die Stelle hier zum Nachfassen." },
  { label: "Archiv", status: "Archiviert", empty: "Abgeschlossene Stellen legst du selbst hier ab." },
];
const OFFERS = { label: "Angebot", status: "Angebote", empty: "" };
export const labelOf = (status: string) => [...CATEGORIES, OFFERS].find((item) => item.status === status)?.label ?? status;
/** «Angebot» gibt es nur noch für ältere Einträge, die schon dort liegen. */
export const categoriesFor = (statuses: (string | undefined)[]) => statuses.includes(OFFERS.status) ? [...CATEGORIES, OFFERS] : CATEGORIES;

/** Kategorie wechseln. Nach dem Nachfassen beginnt keine neue Wochenfrist; den nächsten Termin setzt man selbst. */
export const moveApplication = (application: Application, status: string) => application.status === "Zu kontaktieren" && status === "Im Rennen"
  ? apiRequest<Application>(`/applications/${application.id}/follow-up/complete`, json("POST", {}))
  : apiRequest<Application>("/applications/" + application.id, json("PATCH", { status }));

export const json = (method: string, body: unknown): RequestInit => ({
  method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});
export const errorText = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;
