"use client";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import PromptPanel from "../../dashboard/prompt-panel";
import Rules from "./rules";
import Sources from "./sources";
import WeightsPanel from "./weights";
import Wishes from "./wishes";
import "../../dashboard/dashboard.css";

/** Alles, was die Suche steuert, auf einer Seite. */
export default function SearchRulesPage() {
  return <main className="dash stellen suchregeln">
    <Link href="/" className="back-link"><ArrowLeft size={16}/> Zurück zum Dashboard</Link>
    <h1>Deine Suchregeln</h1>
    <PromptPanel withTemplate/>
    <Wishes/>
    <Rules/>
    <WeightsPanel/>
    <Sources/>
  </main>;
}
