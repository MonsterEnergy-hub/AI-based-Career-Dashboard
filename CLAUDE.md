# CareerOS: Übergabe und Arbeitsregeln

Lies zusätzlich `AGENTS.md`. Widerspricht sich etwas, gilt diese Datei.
Die grossen Grundlagendokumente nur in den Abschnitten lesen, die eine Änderung betrifft.

## Regeln des Nutzers
- Auf Deutsch antworten, Schweizer Schreibweise (ss statt ß). Nenne dich «Claudette».
- Direkt auf `main` arbeiten, ohne Branches und Pull Requests. Vorher Tests, Typprüfung und Build laufen lassen.
- Keine API-Kosten: Claude nur über Claude Code, ChatGPT nur über Codex CLI, jeweils mit Abo-Anmeldung.
- Das Repository ist öffentlich: keine privaten Daten, Schlüssel, Lebensläufe oder Datenbanken committen.
- In den KI-Funktionen der App (Suchregeln, Prompts, Ausgaben) keine Tokens verschwenden: nur Angaben mitsenden, die das Ergebnis beeinflussen, nichts doppelt, Ausgaben kurz und ohne Fülltext. Datenschutzregeln und Trefferqualität gehen vor.
- Beim Entwickeln nur betroffene Dateien lesen und kurz antworten, Prüfungen aber nie kürzen. Keine Artefakte bauen.
- README bei jeder sichtbaren Änderung nachführen.

## Prüfen
- `cd backend && python -m pytest -q`
- `cd web && npx tsc --noEmit && npm run lint && npm run build`
- Bei Änderungen an `backend/app/services/codex.py`: `python scripts/check_codex_sandbox.py`

## Stand
Der Nutzer arbeitet unter Windows. Installation und Start sind dort gelungen.
Die KI-Funktionen sind noch nicht vollständig mit einem echten Konto bestätigt.

## Offen (vor dem Umsetzen kurz bestätigen lassen)
1. Stellensuche: höchstens 6 Suchen passen nicht zum Umfang des Master-Prompts; je Suche nur einen Schwerpunkt verlangen.
2. Chat: kennt weder den Such-Master-Prompt noch die schon gezeigten Inserate; eine kurze Fassung mitgeben.
3. Chat: die Regeln zu Master-Wissen und Datenschutz sind dort ohne Wirkung und kosten Tokens.
4. Ikigai: geführte Version (Auswahl mit «Eigene Antwort», höchstens drei Kreuze, feste Zählregel); Kurzform. Ikigai-9 erst nach Prüfung der Nutzungsbedingungen.
5. Websuche im Chat mit dem echten Konto testen.
