"use client";
import { useEffect, useState } from "react";
import { apiRequest } from "../../lib/api";

type Step = { kind: "search" | "read" | "review"; detail: string };
type Progress = { running: boolean; seconds: number; steps: Step[] };

function Line({ step }: { step: Step }) {
  if (step.kind === "search") return <>Sucht im Web: <span translate="no">{step.detail}</span></>;
  if (step.kind === "read") return <>Liest die Seite: <span translate="no">{step.detail}</span></>;
  return <>Beurteilt die gelesenen Inserate</>;
}

/** Zeigt, was die laufende Anfrage gerade tut, damit langes Warten nicht wie ein Absturz wirkt. */
export default function RunStatus({ runId, label, onCancel }: { runId: string; label: string; onCancel: () => void }) {
  const [progress, setProgress] = useState<Progress | null>(null);
  const [stopping, setStopping] = useState(false);
  useEffect(() => {
    let current = true;
    const load = () => apiRequest<Progress>("/assistant/runs/" + runId).then((next) => { if (current && next.running) setProgress(next); }).catch(() => undefined);
    const timer = setInterval(() => void load(), 1500);
    return () => { current = false; clearInterval(timer); };
  }, [runId]);
  const seconds = progress?.seconds ?? 0;
  const clock = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  return <div className="run-status">
    <p><strong>{stopping ? "Wird abgebrochen …" : label}</strong> <span className="dash-muted" translate="no" aria-hidden="true">{clock}</span></p>
    {Boolean(progress?.steps.length) && <ul>{progress!.steps.slice(-5).map((step) => <li key={step.kind + step.detail}><Line step={step}/></li>)}</ul>}
    <button type="button" className="dash-secondary" disabled={stopping} onClick={() => { setStopping(true); onCancel(); }}>Abbrechen</button>
  </div>;
}
