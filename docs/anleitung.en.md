[← Back to the README](../README.en.md)

# Instructions: Mac, Windows from source, and signing in

There is a ready-made program for Windows. The [README](../README.en.md#windows-ready-made-program-recommended) shows how to start it.

## Mac (Terminal app)

**1. Prepare once:** Install [Python](https://www.python.org/downloads/) 3.11 or later and [Node.js](https://nodejs.org/) (LTS) with their installers. Then:

```bash
curl -fsSL https://claude.ai/install.sh | bash
```

Close the terminal, open it again and sign in (see [Signing in](#signing-in-how-it-works)):

```bash
claude auth login
```

If the terminal says `command not found: claude`, run this and try signing in again:

```bash
echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zshrc && source ~/.zshrc
```

**2. Download and start CareerOS.** This creates the folder `CareerOS` on your desktop with the ZIP file and all extracted files:

```bash
mkdir -p ~/Desktop/CareerOS && cd ~/Desktop/CareerOS
curl -L -o careeros.zip https://github.com/MonsterEnergy-hub/AI-based-Career-Dashboard/archive/refs/heads/main.zip
tar -xf careeros.zip --strip-components=1
bash launch.command
```

**Every time after that:**

```bash
cd ~/Desktop/CareerOS && bash launch.command
```

**Only for ChatGPT** (then reopen the terminal and choose “Sign in with ChatGPT”):

```bash
curl -fsSL https://chatgpt.com/codex/install.sh | sh
```

```bash
codex login
```

## Windows with Python and Node.js (if you want to run the source code yourself)

Run the commands in the app “PowerShell”.

**1. Prepare once.** You need the last command because Windows often cannot find `claude` otherwise.

```powershell
winget install Python.Python.3.12
winget install OpenJS.NodeJS.LTS
irm https://claude.ai/install.ps1 | iex
[Environment]::SetEnvironmentVariable("Path", [Environment]::GetEnvironmentVariable("Path","User") + ";$HOME\.local\bin", "User")
```

Close PowerShell, open it again and sign in (see [Signing in](#signing-in-how-it-works)):

```powershell
claude auth login
```

If you see “The term 'claude' is not recognized”, Claude Code is not installed. Run `irm https://claude.ai/install.ps1 | iex` again and read the message.

**2. Download and start CareerOS.** This creates the folder `CareerOS` on your desktop with the ZIP file and all extracted files:

```powershell
$folder = Join-Path ([Environment]::GetFolderPath("Desktop")) "CareerOS"
New-Item -ItemType Directory -Force $folder | Out-Null
cd $folder
Invoke-WebRequest -Uri https://github.com/MonsterEnergy-hub/AI-based-Career-Dashboard/archive/refs/heads/main.zip -OutFile careeros.zip
tar.exe -xf careeros.zip --strip-components=1
.\start-windows.bat
```

**Every time after that:**

```powershell
cd (Join-Path ([Environment]::GetFolderPath("Desktop")) "CareerOS")
.\start-windows.bat
```

**Only for ChatGPT** (choose “Sign in with ChatGPT”):

```powershell
npm.cmd install -g @openai/codex
codex.cmd login
```

## Signing in: how it works

1. After `claude auth login` your browser opens. Sign in and click “Authorize”.
2. If the browser shows a code, copy **all of it** (including the `#` in the middle), paste it at `Paste code here` and press Enter. Don't share the code with anyone.
3. Only then paste the next block. Otherwise your commands end up in the code field. If that happens, cancel with `Ctrl+C`.
4. Check: `claude auth status` shows `"loggedIn": true`.

## Already installed? How to get the new version

CareerOS does not update itself. Your data is kept in any case.

- **Ready-made Windows program:** close CareerOS, download the ZIP file again, replace the old folder.
- **With Python and Node.js (Mac or Windows):** quit CareerOS and repeat only step 2 of your instructions. If an old version is still running in the background on Windows, the start program ends it by itself. Claude Code and your sign-in stay as they are.

## Good to know

- Start with the Ikigai, the rest builds on it.
- With Python and Node.js the first start takes a few minutes, even if nothing seems to happen. The messages in the terminal are in German. It is ready when you see `CareerOS läuft unter http://127.0.0.1:3000`. Keep the terminal open; `Ctrl+C` quits CareerOS. On Windows you can also close the window.
- If your desktop is synchronised with iCloud or OneDrive, use a folder outside it. Otherwise thousands of files will be uploaded.
- Something stuck? There are [detailed instructions](../INSTALLATION_MACOS.md) (in German); technical information is under [Technology](technik.en.md).
