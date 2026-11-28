# One-time setup of the official Windows build toolchain (MSVC).
# Run in an elevated PowerShell (Run as Administrator):
#   powershell -ExecutionPolicy Bypass -File scripts\setup-windows-build.ps1
#
# Installs: Visual Studio 2022 Build Tools (C++ workload + Windows SDK, incl. signtool),
# Rust (MSVC host) and Node.js LTS - each only if missing.

$ErrorActionPreference = "Stop"
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { throw "Run this script from an elevated (Administrator) PowerShell." }
if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { throw "winget is required (App Installer from the Microsoft Store)." }

function Has-VCTools {
    $vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
    if (-not (Test-Path $vswhere)) { return $false }
    $p = & $vswhere -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
    return [bool]$p
}

if (Has-VCTools) {
    Write-Host "MSVC build tools: already installed"
} else {
    Write-Host "Installing Visual Studio 2022 Build Tools (several GB)..."
    winget install --id Microsoft.VisualStudio.2022.BuildTools -e --accept-source-agreements --accept-package-agreements `
        --override "--wait --passive --norestart --add Microsoft.VisualStudio.Workload.VCTools --add Microsoft.VisualStudio.Component.Windows11SDK.22621 --includeRecommended"
}

if (-not (Get-Command rustup -ErrorAction SilentlyContinue) -and -not (Test-Path "$env:USERPROFILE\.cargo\bin\rustup.exe")) {
    Write-Host "Installing Rust..."
    winget install --id Rustlang.Rustup -e --accept-source-agreements --accept-package-agreements
}
$rustup = if (Get-Command rustup -ErrorAction SilentlyContinue) { "rustup" } else { "$env:USERPROFILE\.cargo\bin\rustup.exe" }
& $rustup toolchain install stable-x86_64-pc-windows-msvc
& $rustup default stable-x86_64-pc-windows-msvc

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host "Installing Node.js LTS..."
    winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements
}

Write-Host ""
Write-Host "Done. Open a NEW terminal in the project folder and run:"
Write-Host "  npm install"
Write-Host "  npm run build:win            # online installer (small)"
Write-Host "  npm run build:win:offline    # air-gapped installer (bundles WebView2)"
