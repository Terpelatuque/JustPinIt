$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$outDir = Join-Path $root "portable"
$exeSrc = Join-Path $root "src-tauri\target\release\justpinit.exe"

if (-not (Test-Path $exeSrc)) {
  throw "Release binary not found: $exeSrc. Run 'npx tauri build --no-bundle' first."
}

New-Item -ItemType Directory -Force -Path $outDir | Out-Null
Copy-Item -Force $exeSrc (Join-Path $outDir "JustPinIt.exe")

$cmdContent = @'
@echo off
setlocal
set "EXE=%~dp0JustPinIt.exe"
set "LNK=%APPDATA%\Microsoft\Windows\Start Menu\Programs\JustPinIt.lnk"

if exist "%LNK%" (
  del "%LNK%"
  echo Removed JustPinIt from Start Menu.
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -Command "$s=(New-Object -COM WScript.Shell).CreateShortcut('%LNK%'); $s.TargetPath='%EXE%'; $s.WorkingDirectory='%~dp0'; $s.IconLocation='%EXE%,0'; $s.Description='JustPinIt Desktop Sticky Notes'; $s.Save()"
  echo Added JustPinIt to Start Menu!
)
pause
'@

Set-Content -Path (Join-Path $outDir "Add to Start Menu.cmd") -Value $cmdContent -Encoding ASCII
Write-Host "Portable build ready at: $outDir"
