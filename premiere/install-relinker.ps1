# Installs Chroma Relinker for Premiere Pro (Windows, current user). Run:
#   pwsh -NoProfile -File premiere/install-relinker.ps1
# Copies the panel to %APPDATA%\Adobe\CEP\extensions and allows unsigned panels
# (PlayerDebugMode) for CEP 11-14. Restart Premiere, then Window > Extensions > Chroma Relinker.
$ErrorActionPreference = 'Stop'
$src  = Join-Path $PSScriptRoot 'ChromaRelinker'
$dest = Join-Path $env:APPDATA 'Adobe\CEP\extensions\london.chroma.relinker'

if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }
New-Item -ItemType Directory -Force $dest | Out-Null
Get-ChildItem $src -Exclude 'test' | Copy-Item -Destination $dest -Recurse -Force

foreach ($v in 11..14) {
    $key = "HKCU:\Software\Adobe\CSXS.$v"
    if (-not (Test-Path $key)) { New-Item $key -Force | Out-Null }
    Set-ItemProperty $key -Name PlayerDebugMode -Value '1'
}
Write-Host "Installed to $dest"
Write-Host 'Restart Premiere Pro, then open Window > Extensions > Chroma Relinker.'
