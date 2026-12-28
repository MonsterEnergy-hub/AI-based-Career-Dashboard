"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import AiConnect from "../ai-connect";

export default function AIOnboardingPage() {
  const [connected, setConnected] = useState(false);
  return <main className="profile-page">
    <Link href="/" className="back-link"><ArrowLeft size={16}/> Zum Dashboard</Link>
    <div className="profile-intro"><span className="eyebrow">DEIN NÄCHSTER SCHRITT</span><h1>Mit welcher KI möchtest du dich verbinden?</h1><p>Wähle die KI, die du bereits nutzt. Du kannst das auch später in den Einstellungen nachholen.</p></div>
    <section className="provider-setting-card"><AiConnect onConnected={() => setConnected(true)}/></section>
    <div className="ai-onboarding-footer"><Link className={connected ? "primary-button" : "secondary-button"} href="/">{connected ? "Zum Dashboard" : "Später verbinden"} <ArrowRight size={15}/></Link></div>
  </main>;
}
