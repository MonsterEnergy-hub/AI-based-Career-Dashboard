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
- README bei jeder sichtbaren Änderung nachführen, auf Deutsch (`README.md`) und Englisch (`README.en.md`).
- Neue Texte der Oberfläche auf Deutsch schreiben und in `web/lib/i18n/en.json` übersetzen.

## Prüfen
- `cd backend && python -m pytest -q`
- `cd web && npx tsc --noEmit && npm run lint && npm run build`
- Bei Änderungen an `backend/app/services/codex.py`: `python scripts/check_codex_sandbox.py`

## Stand
Das Projekt heisst seit dem 28.12.2026 «AI-based Career Dashboard» (Repository `AI-based-Career-Dashboard`), das Programm weiterhin CareerOS.
Der Nutzer arbeitet unter Windows. Installation und Start sind dort gelungen.
Die KI-Funktionen sind noch nicht vollständig mit einem echten Konto bestätigt.

## Offen (vor dem Umsetzen kurz bestätigen lassen)
1. Ikigai: Kurzform ohne KI mit fester Zählregel auswerten. Langform: Die KI erhält zu den Antworten nur Nummern (q01), nicht die Fragen. Ikigai-9 erst nach Prüfung der Nutzungsbedingungen.
2. Websuche im Chat, Stellensuche und Weiterbildungen mit dem echten Konto testen, auch auf Englisch.
3. Fertiges Programm: auf dem PC des Nutzers testen, danach Mac-Fassung und Signatur klären.
