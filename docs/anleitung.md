[← Zurück zum README](../README.md)

# Anleitung: Mac, Windows mit Quellcode und Anmeldung

Für Windows gibt es ein fertiges Programm. Wie du es startest, steht im [README](../README.md#windows-fertiges-programm-empfohlen).

## Mac (App «Terminal»)

**1. Einmalig vorbereiten:** Installiere [Python](https://www.python.org/downloads/) ab 3.11 und [Node.js](https://nodejs.org/) (LTS) mit ihren Installationsprogrammen. Dann:

```bash
curl -fsSL https://claude.ai/install.sh | bash
```

Schliesse das Terminal, öffne es neu und melde dich an (siehe [Anmelden](#anmelden-so-klappt-es)):

```bash
claude auth login
```

Meldet das Terminal `command not found: claude`, führe das aus und versuche die Anmeldung nochmals:

```bash
echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zshrc && source ~/.zshrc
```

**2. CareerOS herunterladen und starten.** Auf dem Desktop entsteht der Ordner `CareerOS` mit der ZIP-Datei und allen entpackten Dateien:

```bash
mkdir -p ~/Desktop/CareerOS && cd ~/Desktop/CareerOS
curl -L -o careeros.zip https://github.com/MonsterEnergy-hub/AI-based-Career-Dashboard/archive/refs/heads/main.zip
tar -xf careeros.zip --strip-components=1
bash launch.command
```

**Jedes weitere Mal:**

```bash
cd ~/Desktop/CareerOS && bash launch.command
```

**Nur für ChatGPT** (danach Terminal neu öffnen, «Sign in with ChatGPT» wählen):

```bash
curl -fsSL https://chatgpt.com/codex/install.sh | sh
```

```bash
codex login
```

## Windows mit Python und Node.js (für alle, die den Quellcode selbst starten wollen)

Führe die Befehle in der App «PowerShell» aus.

**1. Einmalig vorbereiten.** Den letzten Befehl brauchst du, weil Windows `claude` sonst oft nicht findet.

```powershell
winget install Python.Python.3.12
winget install OpenJS.NodeJS.LTS
irm https://claude.ai/install.ps1 | iex
[Environment]::SetEnvironmentVariable("Path", [Environment]::GetEnvironmentVariable("Path","User") + ";$HOME\.local\bin", "User")
```

Schliesse PowerShell, öffne es neu und melde dich an (siehe [Anmelden](#anmelden-so-klappt-es)):

```powershell
claude auth login
```

Kommt «Die Benennung "claude" wurde nicht … erkannt», ist Claude Code nicht installiert. Führe `irm https://claude.ai/install.ps1 | iex` nochmals aus und lies die Meldung.

**2. CareerOS herunterladen und starten.** Auf dem Desktop entsteht der Ordner `CareerOS` mit der ZIP-Datei und allen entpackten Dateien:

```powershell
$ordner = Join-Path ([Environment]::GetFolderPath("Desktop")) "CareerOS"
New-Item -ItemType Directory -Force $ordner | Out-Null
cd $ordner
Invoke-WebRequest -Uri https://github.com/MonsterEnergy-hub/AI-based-Career-Dashboard/archive/refs/heads/main.zip -OutFile careeros.zip
tar.exe -xf careeros.zip --strip-components=1
.\start-windows.bat
```

**Jedes weitere Mal:**

```powershell
cd (Join-Path ([Environment]::GetFolderPath("Desktop")) "CareerOS")
.\start-windows.bat
```

**Nur für ChatGPT** («Sign in with ChatGPT» wählen):

```powershell
npm.cmd install -g @openai/codex
codex.cmd login
```

## Anmelden: so klappt es

1. Nach `claude auth login` öffnet sich der Browser. Melde dich an und klicke auf «Autorisieren».
2. Zeigt der Browser einen Code, kopiere ihn **ganz** (mit dem `#` in der Mitte), füge ihn bei `Paste code here` ein und drücke Enter. Gib den Code niemandem weiter.
3. Füge erst danach den nächsten Block ein. Sonst landen deine Befehle im Code-Feld. Passiert das, brich mit `Ctrl+C` ab.
4. Prüfen: `claude auth status` zeigt `"loggedIn": true`.

## Schon installiert? So bekommst du die neue Fassung

CareerOS aktualisiert sich nicht von selbst. Deine Daten bleiben in jedem Fall erhalten.

- **Fertiges Windows-Programm:** CareerOS schliessen, ZIP-Datei neu herunterladen, alten Ordner ersetzen.
- **Mit Python und Node.js (Mac oder Windows):** CareerOS beenden und nur Schritt 2 deiner Anleitung nochmals ausführen. Läuft unter Windows noch eine alte Version im Hintergrund, beendet das Startprogramm sie selbst. Claude Code und die Anmeldung bleiben bestehen.

## Gut zu wissen

- Fang mit dem Ikigai an, der Rest baut darauf auf.
- Mit Python und Node.js dauert der erste Start einige Minuten, auch wenn scheinbar nichts passiert. Fertig ist es bei `CareerOS läuft unter http://127.0.0.1:3000`. Lass das Terminal offen, mit `Ctrl+C` beendest du CareerOS. Unter Windows kannst du auch das Fenster schliessen.
- Wird dein Desktop mit iCloud oder OneDrive synchronisiert, nimm besser einen Ordner ausserhalb. Sonst werden Tausende Dateien hochgeladen.
- Klemmt etwas? Hier ist die [ausführliche Anleitung](../INSTALLATION_MACOS.md), Technisches steht unter [Technik](technik.md).
