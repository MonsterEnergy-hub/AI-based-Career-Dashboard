import type { Metadata } from "next";
import "./globals.css";
import { LanguageGate } from "./language";
import ConnectionStatus from "./connection-status";
import SettingsShortcut from "./settings-shortcut";

export const metadata: Metadata = {
  title: "CareerOS — Karriere-Dashboard",
  description: "Deine lokale Zentrale für Jobs, Unternehmen und Bewerbungen.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="de">
      <body><LanguageGate>{children}<SettingsShortcut /><ConnectionStatus /></LanguageGate></body>
    </html>
  );
}
