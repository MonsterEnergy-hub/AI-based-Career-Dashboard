"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Settings } from "lucide-react";
import { LanguageSwitch } from "../language";

export default function HeaderControls() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close); document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, [open]);

  return <div className="header-controls" ref={box}>
    <button type="button" className="icon-button gear" aria-label="Einstellungen" aria-expanded={open} onClick={() => setOpen(!open)}><Settings size={21}/></button>
    {open && <div className="settings-menu">
      <Link href="/ikigai">Dein Ikigai</Link>
      <Link href="/profil">Karriereprofil</Link>
      <Link href="/einstellungen/wissen">Deine Unterlagen</Link>
      <Link href="/lebenslauf">Lebenslauf</Link>
      <Link href="/jobs">Deine Stellen</Link>
      <Link href="/radar">Firmen-Radar</Link>
      <Link href="/einstellungen/suche">Deine Suchregeln</Link>
      <Link href="/einstellungen">KI verbinden und Einstellungen</Link>
      <LanguageSwitch/>
    </div>}
  </div>;
}
