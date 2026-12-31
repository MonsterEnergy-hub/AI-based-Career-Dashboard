# Architektur

## Ziel
Local-First-Desktop-Anwendung für macOS und Windows mit Next.js-Frontend, FastAPI-Backend und SQLite. Die Anwendung benötigt für KI, Stellen- und Unternehmensrecherche eine Internetverbindung. Persönliche Arbeitsdaten bleiben lokal auf dem jeweiligen Computer.

## Komponenten
- **web/**: Next.js App Router, React, TypeScript, deutsche UI.
- **backend/app/api/**: FastAPI-Routen und Pydantic-Schemas.
- **backend/app/core/**: Konfiguration, Logging, Sicherheit, Provider-Registry.
- **backend/app/models/** und **repositories/**: SQLAlchemy-Modelle und persistente Zugriffe.
- **backend/app/services/**: Profil, Recherche, Bewertung, Bewerbungen, Dokumente.
- **backend/app/ai/**: Provideradapter OpenAI, Anthropic, Gemini; Orchestrator und Aufgabenrollen.
- **backend/app/research/**: Quellenadapter, ATS-Adapter, Dedupe, Zugriffserkennung und manueller Import.
- **backend/tests/**: Unit- und Integrationstests.

## Datenfluss und Netzgrenzen
Browser → lokale FastAPI → Service/Validierung → Repository → lokale SQLite-Datenbank.

Nur explizit internetabhängige Funktionen kommunizieren mit externen Diensten:
- KI-Aufgaben senden die dafür notwendigen Eingaben an den vom Nutzer gewählten KI-Anbieter.
- Stellen- und Unternehmensrecherche ruft erlaubte öffentliche Quellen ab.
- «Seite lesen» öffnet auf Klick einmal die Web-Adresse, die der Nutzer eingegeben hat.
- Provider-Verbindungstests kommunizieren mit dem jeweiligen Anbieter.

Persönliche Bewerbungsdaten, Dokumente und lokale Datenbank werden nicht automatisch an GitHub oder andere Nutzer übertragen. Bei einer KI-Aufgabe muss vor dem Senden sensibler Dokumentinhalte klar erkennbar sein, dass diese zur Verarbeitung an den ausgewählten Anbieter übertragen werden.

## Verbindungszustände und Verhalten
- Die App soll den Verbindungszustand sichtbar machen.
- Internetabhängige Aktionen müssen bei fehlender Verbindung mit einer verständlichen Meldung abbrechen; keine endlosen Ladezustände und keine stillen Fehler.
- Lokal gespeicherte Inhalte sollen auch bei vorübergehendem Internetausfall weiterhin angezeigt und bearbeitet werden können.
- Rechercheergebnisse müssen Quelle, Abrufzeitpunkt und Verifikationsstatus speichern; veraltete Ergebnisse dürfen nicht als aktuell ausgegeben werden.
- Wiederholungsversuche dürfen keine doppelten Jobs oder Bewerbungen erzeugen.

## Lokale Speicherung
- Standardmässig verwendet CareerOS das Betriebssystem-Benutzerdatenverzeichnis (über `platformdirs`): macOS Application Support, Windows lokales AppData-Verzeichnis.
- SQLite liegt dort in `career_dashboard.db`; Dokumente liegen im Unterordner `documents/`.
- `CAREEROS_DATA_DIR` kann das Datenverzeichnis bewusst überschreiben. `DATABASE_URL` kann optional eine alternative Datenbank konfigurieren.
- Bei einem bestehenden Datenbankfile am früheren Projektpfad wird es beim ersten Start einmalig kopiert, sofern am neuen Standardpfad noch keine Datenbank existiert. Die alte Datei wird nicht gelöscht.
- Programmupdates und Deinstallation dürfen das Benutzerdatenverzeichnis nicht stillschweigend löschen.
- Backup, Wiederherstellung, Export und vollständige Löschung werden als eigene Nutzerfunktionen umgesetzt.

## Sicherheit
- **KI-Datenschutz (verbindlich):** Personenbezogene Identifikatoren dürfen niemals an externe KI-Anbieter übertragen werden. Vor jeder zukünftigen KI-Anfrage müssen Texte lokal durch `app.services.privacy` laufen. E-Mail-Adressen, Telefonnummern, Schweizer AHV-Nummern, IBANs und erkannte Strassen-/PLZ-Adressen werden durch Platzhalter ersetzt; bekannte persönliche Werte (z. B. Name, individuelle Adresse) müssen zusätzlich aus lokalen Profildaten bzw. expliziter Nutzermarkierung übergeben werden. Die bereinigte Fassung muss vor jeder Übertragung manuell geprüft werden. Ohne bestätigte Prüfung oder bei erneut erkannten Kennungen muss die KI-Anfrage fail-closed abbrechen. Platzhalter werden lokal wieder aufgelöst; echte Werte bleiben ausserhalb des Provider-Payloads. Automatische Erkennung ist nicht vollständig und kann Namen, indirekte Identifikatoren oder ungewöhnliche Adressformen übersehen.
- **Netzwerkgrenze:** Frontend (Next.js) und Backend (FastAPI) müssen ausschliesslich an `127.0.0.1` gebunden sein. Die Startskripte und npm-Skripte erzwingen Loopback; TrustedHost, CORS und Origin-/Fetch-Metadata-Prüfung sind zusätzliche Schutzschichten. Keine Bindung an `0.0.0.0` oder LAN-IP. Das schützt gegen Zugriffe von anderen Geräten im WLAN, nicht gegen Schadsoftware oder andere Prozesse unter demselben lokalen Benutzerkonto.
- **Lokale API-Authentifizierung:** Origin-/Host-Prüfungen sind keine Authentifizierung gegen lokale Prozesse. Vor Freigabe für echte persönliche Daten ist zusätzlich ein lokales Sitzungstoken bzw. gleichwertiger Schutz für API-Aufrufe zu implementieren und zu testen.

## Sicherheit
- Secrets über lokale Betriebssystem-Schlüsselbund-Integration; API-Schlüssel niemals in Frontend-Bundles, Logs, SQLite oder Git.
- Provider-Status zeigt den Schlüsselbund plattformneutral als Betriebssystem-Schlüsselbund.
- CORS ist auf die lokalen Frontend-Ursprünge begrenzt.
- Backend standardmässig nur an Loopback binden; keine öffentlich exponierte API als Default.
- Lokale API akzeptiert nur Loopback-/Test-Hosts und blockiert fremde Browser-Origin- und Cross-Site-Fetch-Anfragen.
- Diese Schutzmassnahmen reduzieren Browser-basierte Angriffsflächen, ersetzen aber keine vollständige Authentifizierung gegen andere lokale Prozesse desselben Benutzerkontos.
- Upload-Grössen und Dateitypen validieren; Dokumente nicht ausführen.
- Externe KI-Übermittlung vor CV-Analyse transparent machen.
- Kein automatischer Versand oder Apply-Workflow.

## Laufzeit und Packaging
Der aktuelle Entwicklungsbetrieb benötigt Python 3.11+ und Node.js 20+. Die bestehenden Startskripte sind noch keine eigenständigen Endnutzer-Installer.

Ziel ist eine signierte, plattformspezifische Anwendung für macOS und Windows, die die benötigten Laufzeitkomponenten mitliefert oder einbettet. Nutzer sollen weder Python noch Node.js manuell installieren müssen. Vor einer Technologieentscheidung für Packaging ist zu prüfen, ob Next.js serverseitige Funktionen benötigt oder als statisches Frontend betrieben werden kann. Datenverzeichnis, OS-Keychain, Updates und Prozessstart müssen im Packaging-Konzept berücksichtigt werden.

### Windows-Startskript und laufende Versionen (28.12.2026)
- `start-windows.ps1` prüft vor der Installation und nochmals vor dem Start, wer auf 3000 und 8000 lauscht. Beendet wird ein Prozess nur, wenn Befehlszeile und Antwort auf dem Port beide zu CareerOS passen. Ein fremdes Programm wird mit Namen genannt und bleibt unberührt.
- Startskript und Dienste liegen in einer Windows-Prozessgruppe (Job Object mit «kill on close»). Endet das Startskript, auch durch Schliessen des Fensters, beendet Windows die Dienste mit. Der Browser gehört nicht dazu. Früher liefen sie versteckt weiter und blockierten die Ports.

### Fertiges Windows-Programm (28.12.2026)
- `scripts/build_desktop.py` exportiert die Oberfläche als reine Dateien (`CAREEROS_EXPORT=1`, API unter `/api`) und packt sie mit PyInstaller samt Python in einen Ordner. Next.js braucht keine Serverfunktionen; neue Seiten müssen exportierbar bleiben.
- `backend/app/desktop.py` liefert Oberfläche und API aus einem Prozess unter `127.0.0.1:3000`. Der Port bleibt gleich, damit Browser-Einstellungen und Ursprungsprüfung weiter passen. Datenordner und Schlüsselbund sind dieselben wie beim Start aus dem Quellcode.
- Ordner statt Einzeldatei: Das startet schneller und entpackt nichts in temporäre Ordner.
- `.github/workflows/windows-download.yml` testet das entpackte Programm ohne Python und Node.js im Pfad und veröffentlicht es danach als Release. Es ist nicht signiert; automatische Updates gibt es nicht. `LIZENZEN.txt` enthält die Lizenztexte der mitgelieferten Pakete.

## Open-Source-Strategie
Das GitHub-Repository ist öffentlich. Es enthält Quellcode und technische Dokumentation, nicht Laufzeitdaten oder Nutzerdateien. Releases enthalten nur geprüfte Programmdateien. Bevorzugt MIT/Apache-2.0/BSD-lizenzierte, klar abgegrenzte Bausteine. Externe Jobquellen nur mit zulässigem Zugriff. AGPL-Komponenten werden nicht direkt übernommen, bevor Lizenzfolgen geprüft sind. Details siehe THIRD_PARTY_NOTICES.md.


## Master-Wissen und Bewerbungs-Kontext
- `master_knowledge_items` speichert Originaltext, lokale Quelldatei, bereinigte KI-Fassung, erkannte Markierungen, private Zusatzwerte und expliziten Review-Status lokal.
- PDF/DOCX/TXT-Import ist lokal. Dateigrösse, Seitenzahl und DOCX-Paketgrösse sind begrenzt; gescannte PDFs benötigen lokale OCR.
- Nur aktive, manuell geprüfte Quellen gelangen über `app.services.master_knowledge.build_master_context` in einen späteren KI-Workflow. Nicht freigegebene Quellen bleiben ausgeschlossen.
- `committee_members` und `master_rules` speichern die konfigurierbaren simulierten Gremiumsrollen und verborgenen Prompt-Regeln lokal.
- Das Kontext-Assembly entfernt Profilname und Wohnort, scannt Textfelder rekursiv und verwendet die bereits redigierte Fassung der Wissensquellen. Berufliche Stationen und Arbeitgeber bleiben nutzbar.
- Vor jeder zukünftigen KI-Provider-Integration ist `build_master_context` zu verwenden; Originaltexte dürfen niemals direkt an Provider-Adapter übergeben werden. Diese Architektur ist die Grundlage; produktive KI-Bewerbungsworkflows werden separat implementiert.

- Das Karriereprofil wird erst nach ausdrücklicher manueller Prüfung in den Provider-Kontext aufgenommen; jede Profiländerung setzt die Freigabe zurück. Die bevorzugte Arbeitsregion bleibt als berufliche Präferenz erhalten, präzise Strassen-/Postadressen werden redigiert.


## Claude-Anbindung ohne API-Schlüssel (24.12.2026)
- `app/services/claude_code.py` startet das unveränderte Claude Code als Unterprozess: leerer Arbeitsordner, Prompts über Datei und stdin, keine Projektanweisungen, Hooks oder MCP-Server. Als einziges Werkzeug ist für die Stellensuche `WebSearch` erlaubt.
- `ANTHROPIC_*` und Cloud-Anbieter-Variablen werden entfernt. Verlangt werden `authMethod: claude.ai`, ein Abo-Typ und kein aktiver Schlüssel; sonst Abbruch.
- `app/services/dashboard_chat.py` erzeugt eine redigierte Kurzfassung. Chat und Suche akzeptieren sie nur mit der Prüfsumme der angezeigten Fassung.

## Master-Prompts und Wiederholungsschutz (25.12.2026)
- `app/services/master_prompts.py`: Die Prompts `search` und `cv` sind im Dashboard bearbeitbar und werden bei jeder Suche bzw. CV-Anpassung verwendet. Belegpflicht, Datenschutz und Ausgabeformat stehen fest im Code. `general` ist nur eine Kopiervorlage.
- `app/services/seen_jobs.py`: Als gleiches Inserat gelten gleiche Adresse und gleicher Titel oder gleiche Firma, gleicher Titel und gleicher Ort innerhalb von 60 Tagen. Firmen und Titel werden nie als Ganzes gesperrt; ohne Ortsangabe gilt eine Stelle als neu.
- `app/services/cv_stations.py`: Stationen werden als ganze Blöcke verschoben. Ist eine Kopfzeile nicht eindeutig, bleibt die Reihenfolge unverändert.

## Erlaubnis je KI-Verbindung (28.12.2026)
- `app/services/ai_consent.py` speichert im Datenordner (`ki-freigaben.json`), welche KI der Nutzer erlaubt hat. Ohne Erlaubnis startet weder Claude Code noch Codex, auch nicht zur Statusabfrage, und Schlüssel aus Umgebungsvariablen bleiben unbenutzt. Ein selbst eingegebener API-Schlüssel gilt als Erlaubnis.
- `PUT` und `DELETE /api/providers/{id}/consent` erteilen und entziehen sie. Zurücksetzen der Einstellungen und Löschen aller Daten entziehen alle. Backups enthalten sie nicht.
- `web/app/ai-connect.tsx` ist die gemeinsame Auswahl für Willkommensfenster und Fragebogen-Ende. Ob das Fenster schon erschienen ist, merkt sich nur der Browser.

## Ein Schwerpunkt pro Stellensuche (28.12.2026)
- Höchstens 6 Websuchen reichen nicht für Rankings, zehn Bewerbersysteme und vier Jobplattformen zugleich. Jede Suche bearbeitet deshalb nur `fokus`; die vier Schwerpunkte wechseln sich ab. Nennt der Suchauftrag selbst eine Quelle, geht er vor.
- Die Regel steht fest im Systemprompt und gilt so auch für selbst gespeicherte Master-Prompts. Bekannte Rankings und Arbeitgeber gehen nur mit, wenn der Schwerpunkt sie braucht.

## Wunschfirmen und Lücken (29.12.2026)
- Firmen-Radar (31.12.2026): `services/radar.py`, `routes/radar.py`, Seite `/radar`, Stand unter `preferences["radar"]` (gesehen, gestrichen, letztes Ergebnis). Die Liste sind Wunschfirmen plus `search_memory["employers"]` (bis 60, mit `grund`, `thema`, `ort`). `check` liest alle Karriereseiten ohne KI, 8 gleichzeitig; `discover` sucht mit höchstens 6 Websuchen Firmen aus Listen zu 3 bis 5 Themen aus dem Ikigai (kein festes Schema) und sendet Ikigai, Interessen, Werte, Richtungen, Region, Arbeitsweg und Firmennamen, keinen Lebenslauf, erst nach Freigabe der Kurzfassung. Im Skill steht dasselbe in `radar.md`.
- `preferences["wish_companies"]`, Route `/api/assistant/wish-companies`. Zu den 6 Suchen kommt je Firma eine dazu, höchstens 6 pro Durchgang; `search_memory["wishes_done"]` merkt sich die Runde. Ohne Profilgrundlage gehen keine Wunschfirmen an die KI.
- Vorgaben zu Wunschfirmen und breiten Jobtiteln stehen fest im Systemprompt und gelten auch für selbst gespeicherte Master-Prompts. «Noch nicht durchsucht» berechnet CareerOS selbst, nicht die KI.
- `SEARCH_STATE_KEYS` (Suchstand, Bereich, verwandte Titel, Wunschfirmen) bleiben beim Speichern des Profils erhalten und gehen nicht in den allgemeinen KI-Kontext.
- Jobplattformen sind neu der erste Schwerpunkt.
- 31.12.2026: Treffer stehen im Skill nur noch als Markdown im Chat, die HTML-Karten sind weg. Muss-Kriterien, Frische und die Schweizer Bewerbersysteme sind Ideen aus dem Projekt strelov1/freehire (MIT), ohne kopierten Code und ohne dessen Schnittstelle: Die ist ohne Plan nur privat erlaubt.
- 31.12.2026: Der Skill öffnet Trefferlisten, zeigt Schwächeres kurz in einer Tabelle und hängt bei weniger als 5 guten Treffern eine Runde an (höchstens 18 Suchen). Probesuchen zeigten: Schreibvarianten bringen dieselben Treffer, verwandte Berufe und Nachbarorte neue. `mobility_context` geht als `arbeitsweg` in Suche und Beurteilung (`COMMUTE_RULE`); Zeiten sind Schätzungen, kein Fahrplandienst.

## Ikigai-Kreise, Suchwege und Karriereseiten (29.12.2026)
- `ikigai_fit.py`: Beide KI-Schritte liefern `kreise`; CareerOS prüft die Werte und begrenzt den Score bei einem Nein auf 6. Gespeichert unter `ai_fit_details["circles"]`.
- `search_memory.HOW` beschreibt je Schwerpunkt den Suchweg. Nur der aktuelle geht als `vorgehen` mit; die unveränderte Vorlage geht dafür ohne ihre Schwerpunktliste. Probesuchen zeigten: Domainfilter je Plattform finden mehr, kleine Firmen erscheinen erst ohne die grossen Portale, xing.com lehnt die Websuche ab.
- Erledigt ist eine Wunschfirma nur, wenn ihr Name im Protokoll der echten Suchanfragen steht. Übergangene kommen einmal nochmals dran, danach geht die Runde weiter.
- `career_pages.py` liest Karriereseiten ohne KI, auch ohne bekanntes Bewerbersystem. Titel mit ganzem Suchbegriff bleiben auch ohne Score, blosse Themenwörter nur ab Score 5, darunter sind sie eingeklappt gespeichert und werden nicht nochmals beurteilt. Bereits gezeigte Stellen werden vor dem Lesen aussortiert.
- Die Suche erhält dieselben gekürzten Regeln wie der Chat: «Master-Wissen verbindlich» widersprach der Suche ohne Lebenslauf.
- Im Skill steht das Suchverfahren nur noch in `suche.md`. Der Kompass enthält nur persönliche Regeln, damit alte Kopien neue Verfahren nicht überstimmen.

## Weiterbildungen (28.12.2026)
- Eigene Tabelle `trainings`, getrennt von Stellen und Life Ticker. Dienst `app/services/trainings.py`, Route `/api/trainings`.
- Läuft nur auf Klick, nur über die Abo-Verbindungen und nur mit der freigegebenen Profil-Kurzfassung. Dazu kommen höchstens sechs Zielstellen (verfolgt oder ab Note 4) ohne Firma, Notizen und Kontakte, sowie sechs Gremiumsrollen, die zu Weiterbildungen etwas beitragen. Abgeschaltete Rollen bleiben draussen.
- Der Master-Prompt `training` ist bearbeitbar; Ausgabeformat, Belegpflicht und Suchlimit stehen fest im Code.
- Gleicher Titel beim selben Anbieter gilt als bekannt, auch auf einem anderen Portal. Ausgeblendete werden nicht nochmals vorgeschlagen.

## Chat mit Suchregeln und gezeigten Inseraten (28.12.2026)
- Suchregeln (ohne Schwerpunktwechsel) und die letzten 25 gezeigten Inserate gehen nur mit, wenn das Profil freigegeben ist, das Gespräch von Stellen handelt (Stichwörter in den letzten Nutzernachrichten, ohne KI) und die Verbindung im Web suchen kann.
- Die Vorgaben «Master-Wissen» und «Datenschutz» entfallen im Chat: Master-Wissen geht dort nicht mit, und bereinigt wird lokal im Code. Hat der Nutzer ihren Text geändert, gehen sie mit.

## Ikigai in Kurzform und Langform (28.12.2026)
- Beide Formen liegen getrennt unter `ikigai.interview`: Langform wie bisher in `answers`/`completed`, Kurzform in `short`. `form` merkt sich die zuletzt genutzte. Gespeichert wird nur die offene Form.
- Kurzantworten speichern den Fragetext mit, damit KI, Kopie und spätere Fragenänderungen den Bezug behalten. Eine abgeschlossene Form genügt für die Auswertung; vorhandene Antworten der anderen fliessen mit ein und stehen in der Vorschau.
- Neue Antworten löschen die Auswertung nicht mehr, sondern markieren sie als `outdated`, bis eine neue sie ersetzt.
- Themen und Quellen der Kurzform stehen in `docs/ikigai.md`. Fragen aus geprüften Skalen werden nicht übernommen.

## Deutsch und Englisch (28.12.2026)
- Im Code stehen nur die deutschen Texte. Eine eigene JSX-Laufzeit (`web/lib/i18n`, eingetragen als `jsxImportSource`) ersetzt sie beim Anzeigen durch die englische Fassung aus `en.json`. Einträge mit `{0}` gelten für Texte mit eingesetzten Werten. So bleiben Komponenten, gespeicherte Werte, Statusnamen und Vergleiche unverändert, und es braucht keine zusätzliche Bibliothek.
- Übersetzt werden nur Texte und sichtbare Attribute, nie `value`. Was nicht im Wörterbuch steht, erscheint unverändert, zum Beispiel eigene Eingaben. `translate="no"` nimmt ein Element aus. Ausserhalb von JSX (Rückfragen, Kopieren) steht `t()`.
- Die Sprache liegt im Browser (`careeros-language`), sonst entscheidet die Browsersprache. Ein Wechsel lädt die Seite neu. `LanguageGate` zeigt Inhalte erst im Browser, weil die Sprache beim Bauen noch nicht bekannt ist.
- Jede Anfrage schickt `Accept-Language`. Bei Englisch hängt `prepare_ai_prompt` allen KI-Aufträgen dieselbe kurze Sprachanweisung an, und die Vorlagen der Master-Prompts kommen auf Englisch. Selbst gespeicherte Master-Prompts bleiben, wie sie sind. Fehlermeldungen bleiben im Programmkern deutsch und werden in der Oberfläche übersetzt.
- `npm run lint` und `test_language.py` melden fehlende Übersetzungen.

## Profil aus eigenen Unterlagen (28.12.2026)
- `app/services/profile_import.py` erkennt Stationen, Ausbildung, Kompetenzen und Sprachen mit festen Regeln, ohne KI. Das Ergebnis ist nur ein Vorschlag. `POST /api/profile-import/{id}/apply` ergänzt das Profil, überschreibt nichts, legt eine Profilversion an und hebt die KI-Freigabe auf. Gleiche Firma mit gleichem Startjahr gilt als dieselbe Station, damit Lebenslauf und Zeugnis sich nicht doppeln.
- Auf Wunsch liest Claude oder ChatGPT die Unterlage. Gesendet wird genau die gezeigte bereinigte Fassung, nach Bestätigung und mit Prüfsumme. `build_master_context` geht hier bewusst nicht mit: Zum Abschreiben braucht es kein Profil, und es spart Tokens.
- `app/services/website_import.py` liest eine Adresse nur auf Klick, ohne Anmeldung und ohne Folgeseiten. Erlaubt sind öffentliche Adressen über http(s) auf den üblichen Ports. Verbunden wird mit der zuvor geprüften IP-Adresse, auch nach jeder Weiterleitung, damit keine Seite ins eigene Netz führt. Die Adresse steht nur im lokalen Feld `original_filename`, weil sie den Namen enthalten kann.
- LinkedIn verlangt eine Anmeldung und wird nicht geöffnet. Der Weg führt über «Als PDF speichern».
- Die Profil-Kurzfassung enthält neu `stationen`, `ausbildung` und `sprachen`, je Station eine Zeile. `PUT /api/profile` lässt Felder stehen, die ein Formular nicht mitschickt; vorher löschte das Profilformular die Stationen.
- Zeiträume wie «01.2020 - 03.2023» gelten nicht mehr als Telefonnummer. Ganze Daten wie ein Geburtsdatum werden weiterhin ersetzt.

## Suche mit Grundlage, gelesene Inserate und Abbrechen (28.12.2026)
- `basis` bestimmt im Backend, was mitgeht: `profile` die Kurzfassung, `ikigai` dieselbe ohne Überblick, Stationen, Ausbildung und Kompetenzen, `none` nichts aus dem Profil, auch keine gezeigten Stellen und bekannten Arbeitgeber. Weiterbildungen suchen immer mit der ganzen Kurzfassung, weil sie Lücken zu Zielstellen suchen.
- Vorher ging der Chat ohne Freigabe still ohne Profil los. Jetzt zeigt er die Kurzfassung und wartet auf «Geprüft, mitsenden» oder die Wahl «Ohne Profil». `POST /api/assistant/context/approve` gibt nur die Fassung mit der passenden Prüfsumme frei. `local_preview` in `build_master_context` dient nur dieser Anzeige und geht nie an eine KI.
- Ohne KI-Auswertung des Ikigai zählen die Antworten des Fragebogens selbst.
- `app/services/ad_reader.py` öffnet gefundene Inserate über `website_import` und lässt sie in einem zweiten KI-Aufruf ohne Werkzeuge beurteilen. Das kostet zusätzliche Tokens, dafür beruht der Score auf dem Inserat statt auf dem Suchergebnis. Je Inserat gehen höchstens 2500 Zeichen mit.
- Fremder Seitentext und Websuche gehen nie im selben Aufruf mit: Eine präparierte Seite könnte sonst Profilangaben in eine Suchanfrage schleusen. Enthält eine Chatnachricht einen lesbaren Link, fällt die Websuche für diese Antwort weg.
- `app/services/cli_process.py` ersetzt `subprocess.run`. Unter Windows beendete das Zeitlimit nur `claude.cmd`, der eigentliche Prozess hielt die Ausgabe offen, und die Anfrage hing weiter. Jetzt endet der ganze Prozessbaum, auch beim Abbrechen.
- `app/services/progress.py` hält den Fortschritt laufender Anfragen nur im Arbeitsspeicher. Claude Code läuft dafür bei Websuchen mit `stream-json`.

## Seiten, die erst im Browser entstehen (28.12.2026)
- `app/services/page_renderer.py` öffnet eine Seite nur dann im installierten Edge oder Chrome, wenn der Nutzer den Link selbst angegeben hat und der Quelltext fast leer ist, aber Skripte enthält. Von der KI gefundene Inserate laufen nie im Browser. Kein neues Paket, kein eigener Browser im Download.
- Der Browser läuft unsichtbar mit leerem Wegwerf-Profil, also ohne Anmeldungen und Cookies des Nutzers. Alle Verbindungen gehen über einen Vermittler auf `127.0.0.1`, der nur `CONNECT` zu öffentlichen Adressen auf Port 443 erlaubt. Seitenskripte erreichen dadurch weder CareerOS noch das Heimnetz. Gesperrte Seiten (401, 403, 429) werden nicht im Browser wiederholt.
- Eine gewählte Datei wird sofort gelesen. Bezeichnung, Art und private Angaben sind freiwillig. Ins Profil kommt weiterhin nur, was der Nutzer prüft und übernimmt.
- Klappt es im Browser nicht, nennt die Meldung den Grund (kein Browser, zu langsam, nicht gestartet). `scripts/check_page_reading.py` prüft unter Windows mit Edge und Chrome eine echte https-Seite.
- Als PDF gespeicherte Webseiten: Gesperrt gesetzte Titel werden zusammengezogen, sich wiederholende Seitenköpfe entfernt. Dokumente dürfen neu 40 MB gross sein, weil solche PDFs die Bilder der Seite enthalten.

## Was die KI von Unterlagen liest (28.12.2026)
- Entscheid des Nutzers: Beim Verbinden von Claude oder ChatGPT wählt er «Alles automatisch lesen» oder «Nur ausgewählte Unterlagen» . Im Willkommensfenster, vor dem Ikigai, ist nichts vorausgewählt; ohne Wahl gilt «Nur ausgewählte Unterlagen». Die Wahl steht je KI als `<anbieter>:unterlagen` in `ki-freigaben.json` und erlischt mit dem Trennen der Verbindung.
- `POST /api/profile-import/{id}/ai-auto` prüft diese Erlaubnis im Backend. Gesendet wird dieselbe bereinigte Fassung wie bei der Einzelauswahl, erkannte Restdaten brechen ab. Ins Profil kommt nur, was der Nutzer übernimmt; `reviewed_for_ai` und `ai_reviewed_for_context` ändern sich nicht.
- «Deine Unterlagen» verlangt keine Angaben mehr: `profile_import.guess_type` bestimmt die Art, der Dateiname oder Art und Datum bilden die Bezeichnung (`source_type="auto"`). Die Profilfreigabe liegt eingeklappt unter «Erweitert».

## Stellen im Chat als Karten (28.12.2026)
- Empfiehlt die KI im freien Chat offene Stellen, hängt sie einen Block ```` ```stellen ```` mit denselben Feldern wie bei der Stellensuche an. `split_chat_jobs` trennt ihn ab, `parse_found_jobs` prüft ihn, `_store_found` speichert ohne Dubletten. So gibt es nur eine Stellenkarte und einen Weg in die Datenbank.
- Nachrichten merken sich `ids`, `hidden` und `trainings`, damit die Karten beim erneuten Öffnen erscheinen. An die KI geht nur `role` und `content`.
- `rich-text.tsx` stellt Links und Tabellen dar. Tabellen mit einer Note von 1 bis 10 in der ersten Spalte, auch aus alten Chats, sehen aus wie Stellenkarten. Links sind nur mit http(s) erlaubt, HTML aus Antworten wird nie ausgeführt.

## Lesbare Profil-Vorschau und kürzere Chat-Regeln (28.12.2026)
- `profile-preview.tsx` zeigt die Kurzfassung mit Überschriften statt JSON. Leere Felder fehlen, unbekannte erscheinen mit ihrem Rohnamen, damit nie etwas ungesehen mitgeht. Bei «Nur Ikigai» trägt jeder Teil aus dem Lebenslauf den Hinweis «bleibt hier»; die Freigabe gilt weiterhin für die ganze Kurzfassung.
- `master_instructions(for_chat=True)` lässt unveränderte Standardrollen weg, ausser den vier in `CHAT_ROLES`. Geänderte Rollen gehen immer mit; sind nur andere aktiv, gelten diese. Die Wahrheitsregel verweist im Chat nicht mehr auf das Master-Wissen, weil es dort nicht mitgeht.

## Ein Karriereprofil (28.12.2026)
- `/profil` ist das einzige Profilformular, `/karrierepfad` leitet dorthin. Es schickt kein `ikigai` mit; das gehört dem Fragebogen. Unveränderte Stationen behalten Firma, Titel und Zeitraum aus dem Lebenslauf.
- Region, Ausbildung, Erfahrung und Sprachen gehören dem Profil. Fragebogen und Profilseite zeigen und speichern dieselben Daten (`web/lib/profile-entries.ts`); die Auswertung nimmt die Angabe aus dem Profil.
- Die vier Ikigai-Antworten des alten Formulars (`what_i_love` usw.) bleiben gespeichert, stehen in der Ikigai-Detailansicht und gelten für die KI, solange der Fragebogen leer ist. Interessen, Werte und Arbeitsumfeld stehen neu in der Kurzfassung für Chat und Suche.

## CareerOS als Claude-Skill (28.12.2026)
- `.claude-plugin/marketplace.json` macht das Repository zum Marktplatz, `skill/` ist das Plugin. Es enthält Text, ein Bild und ein kleines Python-Skript ohne Zusatzpakete und ohne Netzzugriff, keine Hooks, keine Daten: `word.py` macht aus dem Kompass (Markdown) das Word-Dokument. So bleibt das Aussehen gleich, und Claude schreibt keine Gestaltung (weniger Tokens). Ohne Python kommt alles als Text. CareerOS bleibt unabhängig davon.
- `scripts/build_skill.py` packt daraus `careeros.skill` und `careeros.plugin` für Claude sowie `careeros-chatgpt.zip` für ChatGPT (gleicher Inhalt wie `.skill`); Codex liest `.claude-plugin/marketplace.json` direkt. `windows-download.yml` hängt alle drei an jede Veröffentlichung, damit die Knöpfe im README immer die neueste Fassung laden.
- `SKILL.md` steuert den Ablauf; Fragen, Kompass, Suche, Weiterbildung und Lebenslauf liegen daneben und werden erst bei Bedarf gelesen, damit wenig Tokens anfallen. `backend/tests/test_skill.py` hält Fragen und Master-Prompts mit dem Programm gleich.
- Der persönliche Kompass entsteht erst nach einer Vorschau und liegt nur beim Nutzer, nie in diesem Repository.

## Eine Seite für alle Stellen (28.12.2026)
- `/jobs` («Deine Stellen») zeigt neue und abgelegte Stellen; `/bewerbungen` leitet dorthin weiter. `?ansicht=<Status>` öffnet eine Kategorie direkt.
- Dashboard, Chat und Seite teilen sich `job-card.tsx`, die Bezeichnungen und den Kategoriewechsel aus `dashboard/types.ts`. Gespeicherte Statuswerte sind unverändert.
- «Angebote» bleibt als alter Status erhalten und erscheint als «Angebot» nur, wenn dort noch Einträge liegen.

## Eine Seite für alle Suchregeln (29.12.2026)
- `/einstellungen/suche` («Deine Suchregeln») enthält Master-Prompt, Wunschfirmen, Regeln, Gremium, Gewichtung und Quellen; `/suchprompts` leitet dorthin. Der Master-Prompt ist dieselbe Komponente wie im Dashboard (`prompt-panel.tsx`).
- Eigene Regeln (`custom_…`) lassen sich löschen, mitgelieferte nur ändern oder ausschalten. Unverändert angezeigte Vorlagen werden im Original zurückgespeichert, auch auf Englisch.
- Gewichte werden gesammelt gespeichert: eine Profilversion und eine erneute Freigabe statt einer pro Regler.

## Aufteilung der Anleitung (29.12.2026)
- Das README zeigt nur, was jemand zum Entscheiden und Starten braucht. Details liegen in `docs/funktionen.md`, `docs/anleitung.md`, `docs/ikigai.md` und `docs/technik.md`, jeweils mit englischer Fassung `*.en.md`.
- Neue Funktionen kommen nach `docs/funktionen.md`; ins README nur, wenn sie den ersten Eindruck oder den Start ändern.
