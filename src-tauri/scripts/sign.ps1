# Authenticode signing hook, called by the Tauri bundler for every binary/installer
# (bundle.windows.signCommand). Without configuration it does nothing, so
# unsigned local builds keep working.
#
# Option A - certificate in the Windows certificate store:
#   $env:PULSETERM_SIGN_THUMBPRINT = "<SHA1 thumbprint>"
# Option B - PFX file (e.g. in CI from a secret):
#   $env:PULSETERM_SIGN_PFX = "C:\path\cert.pfx"; $env:PULSETERM_SIGN_PFX_PASSWORD = "..."
# Optional: $env:PULSETERM_SIGNTOOL = full path to signtool.exe
param([Parameter(Mandatory = $true)][string]$File)

$ErrorActionPreference = "Stop"
$thumb = $env:PULSETERM_SIGN_THUMBPRINT
$pfx = $env:PULSETERM_SIGN_PFX
if (-not $thumb -and -not $pfx) {
    Write-Host "[sign] signing not configured - leaving $File unsigned"
    exit 0
}

$signtool = $env:PULSETERM_SIGNTOOL
if (-not $signtool) {
    $cmd = Get-Command signtool.exe -ErrorAction SilentlyContinue
    if ($cmd) { $signtool = $cmd.Source }
}
if (-not $signtool) {
    $signtool = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin" -Recurse -Filter signtool.exe -ErrorAction SilentlyContinue |
        Where-Object { $_.FullName -match '\\x64\\' } | Sort-Object FullName -Descending | Select-Object -First 1 -ExpandProperty FullName
}
if (-not $signtool) { throw "[sign] signtool.exe not found (install the Windows SDK or set PULSETERM_SIGNTOOL)" }

$timestamp = if ($env:PULSETERM_TIMESTAMP_URL) { $env:PULSETERM_TIMESTAMP_URL } else { "http://timestamp.digicert.com" }
$signArgs = @("sign", "/fd", "sha256", "/tr", $timestamp, "/td", "sha256", "/d", "PulseTerm")
if ($thumb) { $signArgs += @("/sha1", $thumb) }
else {
    $signArgs += @("/f", $pfx)
    if ($env:PULSETERM_SIGN_PFX_PASSWORD) { $signArgs += @("/p", $env:PULSETERM_SIGN_PFX_PASSWORD) }
}
$signArgs += $File

& $signtool @signArgs
if ($LASTEXITCODE -ne 0) { throw "[sign] signtool failed for $File (exit $LASTEXITCODE)" }
Write-Host "[sign] signed $File"
