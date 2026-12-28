param(
    [switch]$SmokeTest,
    [switch]$NoBrowser
)
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root
$env:NEXT_TELEMETRY_DISABLED = "1"

function Stop-CareerOSProcess($Process) {
    if ($null -ne $Process) {
        try {
            if (-not $Process.HasExited) { Stop-Process -Id $Process.Id -Force -ErrorAction SilentlyContinue }
        } catch {}
    }
}

function Get-PortOwner {
    @(Get-NetTCPConnection -State Listen -LocalPort 3000, 8000 -ErrorAction SilentlyContinue |
        Where-Object { @("127.0.0.1", "0.0.0.0", "::") -contains $_.LocalAddress })
}

# Nur beenden, was sicher CareerOS ist: Der Befehl und die Antwort auf dem Port müssen beide passen.
function Test-IsCareerOS($Port, $Process) {
    if ($null -eq $Process) { return $false }
    $Command = [string]$Process.CommandLine
    $IsApi = $Command -like "*uvicorn*app.main:app*"
    $IsPage = $Command -match "next[\\/]dist[\\/]bin[\\/]next.*start.*127\.0\.0\.1"
    $IsProgram = $Process.Name -eq "CareerOS.exe"
    try {
        if ($Port -eq 8000 -and $IsApi) {
            return (Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:8000/api/health" -TimeoutSec 5).Content -like "*career-management-api*"
        }
        if ($Port -eq 3000 -and ($IsPage -or $IsProgram)) {
            return (Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:3000" -TimeoutSec 5).Content -like "*CareerOS*"
        }
    } catch {}
    return $false
}

function Clear-CareerOSPorts {
    $Old = @()
    foreach ($Owner in Get-PortOwner) {
        $Process = Get-CimInstance Win32_Process -Filter "ProcessId = $($Owner.OwningProcess)" -ErrorAction SilentlyContinue
        if (-not (Test-IsCareerOS $Owner.LocalPort $Process)) {
            # Kann sich inzwischen selbst beendet haben.
            if (-not (Get-PortOwner | Where-Object { $_.LocalPort -eq $Owner.LocalPort })) { continue }
            $Name = if ($Process) { $Process.Name } else { "unbekannt" }
            throw "Ein anderes Programm belegt Port $($Owner.LocalPort): $Name (Prozess $($Owner.OwningProcess)). Beende es oder starte den Computer neu, dann starte CareerOS nochmals."
        }
        $Old += $Owner.OwningProcess
    }
    if ($Old.Count -eq 0) { return }
    Write-Host "CareerOS läuft noch im Hintergrund. Die laufende Version wird beendet, deine Daten bleiben erhalten." -ForegroundColor Yellow
    $Old | Select-Object -Unique | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
    for ($i=0; $i -lt 20; $i++) {
        if (@(Get-PortOwner).Count -eq 0) { return }
        Start-Sleep -Milliseconds 500
    }
    throw "Das laufende CareerOS liess sich nicht beenden. Starte den Computer neu und versuche es nochmals."
}

# Windows beendet alles in dieser Gruppe, sobald das Startprogramm endet, auch beim Schliessen des Fensters.
function New-ProcessGroup {
    try {
        Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class CareerOSGroup {
    [StructLayout(LayoutKind.Sequential)]
    struct Limits {
        public long PerProcessTime, PerJobTime;
        public uint Flags;
        public UIntPtr MinWorkingSet, MaxWorkingSet;
        public uint ActiveProcesses;
        public UIntPtr Affinity;
        public uint Priority, Scheduling;
        public ulong Io1, Io2, Io3, Io4, Io5, Io6;
        public UIntPtr ProcessMemory, JobMemory, PeakProcessMemory, PeakJobMemory;
    }
    [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr CreateJobObject(IntPtr security, IntPtr name);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr job, int kind, ref Limits limits, int size);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
    static IntPtr job;
    // 0x2000: mit dem letzten Zugriff alles beenden. 0x1000: neu gestartete Programme gehoeren nicht dazu.
    public static bool Set(bool includeNew) {
        Limits limits = new Limits();
        limits.Flags = includeNew ? 0x2000u : 0x3000u;
        return SetInformationJobObject(job, 9, ref limits, Marshal.SizeOf(typeof(Limits)));
    }
    public static bool Start() {
        job = CreateJobObject(IntPtr.Zero, IntPtr.Zero);
        return job != IntPtr.Zero && Set(true) && AssignProcessToJobObject(job, GetCurrentProcess());
    }
}
'@
        return [CareerOSGroup]::Start()
    } catch { return $false }
}

$BackendProcess = $null
$FrontendProcess = $null
try {
    Write-Host "CareerOS – lokale Installation" -ForegroundColor Cyan
    Clear-CareerOSPorts
    $PythonCommand = $null
    $PythonPrefix = @()
    if (Get-Command py -ErrorAction SilentlyContinue) {
        foreach ($Version in @("3.12", "3.11", "3")) {
            try {
                & py "-$Version" -c 'import sys; raise SystemExit(0 if sys.version_info >= (3,11) else 1)' 2>$null
                if ($LASTEXITCODE -eq 0) { $PythonCommand = "py"; $PythonPrefix = @("-$Version"); break }
            } catch {}
        }
    }
    if (-not $PythonCommand -and (Get-Command python -ErrorAction SilentlyContinue)) {
        & python -c 'import sys; raise SystemExit(0 if sys.version_info >= (3,11) else 1)' 2>$null
        if ($LASTEXITCODE -eq 0) { $PythonCommand = "python" }
    }
    if (-not $PythonCommand) { throw "Python 3.11 oder neuer fehlt. Installation: https://www.python.org/downloads/" }

    $NodeCommand = (Get-Command node -ErrorAction SilentlyContinue).Source
    if (-not $NodeCommand) { throw "Node.js 20.9 oder neuer fehlt. Installation: https://nodejs.org/" }
    $NodeVersion = (& $NodeCommand -p "process.versions.node").Trim()
    if ([version]($NodeVersion.Split('-')[0]) -lt [version]'20.9') { throw "Node.js $NodeVersion gefunden. Benötigt wird Version 20.9 oder neuer." }
    Write-Host "Python und Node.js gefunden."

    $VenvPython = Join-Path $Root "backend\.venv\Scripts\python.exe"
    if (-not (Test-Path $VenvPython)) {
        & $PythonCommand @PythonPrefix -m venv (Join-Path $Root "backend\.venv")
        if ($LASTEXITCODE -ne 0) { throw "Die Python-Umgebung konnte nicht erstellt werden." }
    }
    Write-Host "Prüfe Python-Abhängigkeiten …"
    & $VenvPython -m pip install --upgrade pip
    if ($LASTEXITCODE -ne 0) { throw "pip konnte nicht aktualisiert werden." }
    & $VenvPython -m pip install --require-hashes -r (Join-Path $Root "backend\requirements.lock")
    if ($LASTEXITCODE -ne 0) { throw "Python-Abhängigkeiten konnten nicht installiert werden." }

    $WebDir = Join-Path $Root "web"
    $LockStamp = Join-Path $WebDir "node_modules\.careeros-lock-hash"
    # .NET statt Get-FileHash: Der Befehl fehlt, wenn Windows PowerShell aus PowerShell 7 gestartet wird.
    $Sha256 = [System.Security.Cryptography.SHA256]::Create()
    $LockHash = [System.BitConverter]::ToString($Sha256.ComputeHash([System.IO.File]::ReadAllBytes((Join-Path $WebDir "package-lock.json")))).Replace("-", "")
    $SavedLockHash = if (Test-Path $LockStamp) { (Get-Content $LockStamp -Raw).Trim() } else { "" }
    if (-not (Test-Path (Join-Path $WebDir "node_modules\next")) -or $SavedLockHash -ne $LockHash) {
        Write-Host "Installiere Frontend-Abhängigkeiten …"
        Push-Location $WebDir
        try {
            npm.cmd ci --no-audit --no-fund
            if ($LASTEXITCODE -ne 0) { throw "Node.js-Abhängigkeiten konnten nicht installiert werden." }
            Set-Content -Path $LockStamp -Value $LockHash -NoNewline
        }
        finally { Pop-Location }
    }

    Write-Host "Baue die CareerOS-Oberfläche …"
    Push-Location (Join-Path $Root "web")
    try { npm.cmd run build; if ($LASTEXITCODE -ne 0) { throw "Der Frontend-Build ist fehlgeschlagen." } }
    finally { Pop-Location }

    $BackendLog = Join-Path $Root "backend-start.log"
    $BackendError = Join-Path $Root "backend-error.log"
    $FrontendLog = Join-Path $Root "frontend-start.log"
    $FrontendError = Join-Path $Root "frontend-error.log"
    @($BackendLog, $BackendError, $FrontendLog, $FrontendError) | ForEach-Object { if (Test-Path $_) { Remove-Item $_ -Force } }
    # Während der Installation kann etwas Neues gestartet sein.
    Clear-CareerOSPorts
    $Grouped = New-ProcessGroup
    if (-not $Grouped) { Write-Host "Hinweis: Bitte beende CareerOS mit Ctrl+C, nicht über das Schliessen des Fensters." -ForegroundColor Yellow }
    $BackendProcess = Start-Process -FilePath $VenvPython -ArgumentList @("-m","uvicorn","app.main:app","--host","127.0.0.1","--port","8000") -WorkingDirectory (Join-Path $Root "backend") -PassThru -NoNewWindow -RedirectStandardOutput $BackendLog -RedirectStandardError $BackendError

    $ApiReady = $false
    for ($i=0; $i -lt 30; $i++) {
        if ($BackendProcess.HasExited) { throw "Das Backend wurde beendet. Details: $BackendError" }
        try { Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:8000/api/health" -TimeoutSec 2 | Out-Null; $ApiReady = $true; break } catch { Start-Sleep -Seconds 1 }
    }
    if (-not $ApiReady) { throw "Die lokale API wurde nicht rechtzeitig erreichbar. Details: $BackendError" }

    $FrontendProcess = Start-Process -FilePath $NodeCommand -ArgumentList @("node_modules/next/dist/bin/next","start","--hostname","127.0.0.1") -WorkingDirectory (Join-Path $Root "web") -PassThru -NoNewWindow -RedirectStandardOutput $FrontendLog -RedirectStandardError $FrontendError
    $UiReady = $false
    for ($i=0; $i -lt 60; $i++) {
        if ($FrontendProcess.HasExited) { throw "Das Frontend wurde beendet. Details: $FrontendError" }
        try { Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:3000" -TimeoutSec 2 | Out-Null; $UiReady = $true; break } catch { Start-Sleep -Seconds 1 }
    }
    if (-not $UiReady) { throw "Das Dashboard wurde nicht rechtzeitig erreichbar. Details: $FrontendError" }

    if (-not $SmokeTest -and -not $NoBrowser) {
        # Der Browser soll offen bleiben, wenn CareerOS endet.
        if ($Grouped) { [CareerOSGroup]::Set($false) | Out-Null }
        Start-Process "http://127.0.0.1:3000"
        Start-Sleep -Seconds 3
        if ($Grouped) { [CareerOSGroup]::Set($true) | Out-Null }
    }
    Write-Host ""
    Write-Host "CareerOS läuft unter http://127.0.0.1:3000" -ForegroundColor Green
    if ($SmokeTest) { Write-Host "Smoke-Test erfolgreich."; exit 0 }
    Write-Host "Dieses Fenster geöffnet lassen. Zum Beenden Ctrl+C drücken oder das Fenster schliessen."
    while (-not $BackendProcess.HasExited -and -not $FrontendProcess.HasExited) { Start-Sleep -Seconds 2 }
    if ($BackendProcess.HasExited) { throw "Das Backend wurde unerwartet beendet. Details: $BackendError" }
    if ($FrontendProcess.HasExited) { throw "Das Frontend wurde unerwartet beendet. Details: $FrontendError" }
}
catch {
    Write-Host ""
    Write-Host "CareerOS konnte nicht gestartet werden: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "Die Startprotokolle liegen im CareerOS-Ordner (backend-start.log / backend-error.log / frontend-start.log / frontend-error.log)."
    exit 1
}
finally {
    Stop-CareerOSProcess $FrontendProcess
    Stop-CareerOSProcess $BackendProcess
}
