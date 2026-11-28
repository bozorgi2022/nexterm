# Assemble distributable packages into ./packages/ from the outputs of
#   npm run build:win   and   npm run build:win:offline
# Produces:
#   PulseTerm-<ver>-windows-x64.zip           (online installer + MSI + portable exe)
#   PulseTerm-<ver>-windows-x64-offline.zip   (installers with bundled WebView2)
#   PulseTerm-<ver>-linux-build-kit.tar.gz    (source + Dockerfile/script to build .deb/.AppImage/.rpm)
#   SHA256SUMS.txt
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$ver = (Get-Content package.json -Raw | ConvertFrom-Json).version
$rel = Join-Path $root "release"
$out = Join-Path $root "packages"
$stage = Join-Path $out "_stage"
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Force $out, $stage | Out-Null

function Copy-Req([string]$src, [string]$dst) {
    if (-not (Test-Path $src)) { throw "missing $src - run the Windows builds first" }
    New-Item -ItemType Directory -Force (Split-Path -Parent $dst) | Out-Null
    Copy-Item $src $dst
}
function Write-Readme([string]$src, [string]$dst) {
    $text = (Get-Content $src -Raw -Encoding UTF8) -replace "`r?`n", "`r`n"
    [IO.File]::WriteAllText($dst, $text, (New-Object Text.UTF8Encoding $true))   # BOM for Notepad
}
function Write-Sums([string]$dir) {
    $lines = Get-ChildItem $dir -Recurse -File | Where-Object Name -ne "SHA256SUMS.txt" | Sort-Object FullName | ForEach-Object {
        $rel = $_.FullName.Substring($dir.Length + 1).Replace('\', '/')
        "{0}  {1}" -f (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLower(), $rel
    }
    [IO.File]::WriteAllLines((Join-Path $dir "SHA256SUMS.txt"), $lines)
}

# --- Windows (online + portable) ---
$w = Join-Path $stage "PulseTerm-$ver-windows-x64"
Copy-Req "$rel\PulseTerm_${ver}_x64-setup-online.exe" "$w\Installer\PulseTerm_${ver}_x64-setup.exe"
Copy-Req "$rel\PulseTerm_${ver}_x64_en-US-online.msi" "$w\Installer\PulseTerm_${ver}_x64_en-US.msi"
Copy-Req "$root\target\release\pulseterm.exe" "$w\Portable\pulseterm.exe"
Copy-Req "$root\target\release\WebView2Loader.dll" "$w\Portable\WebView2Loader.dll"
Write-Readme "$root\packaging\README-WINDOWS.txt" "$w\README.txt"
Write-Sums $w

# --- Windows offline ---
$wo = Join-Path $stage "PulseTerm-$ver-windows-x64-offline"
Copy-Req "$rel\PulseTerm_${ver}_x64-setup-offline.exe" "$wo\Installer\PulseTerm_${ver}_x64-setup-offline.exe"
Copy-Req "$rel\PulseTerm_${ver}_x64_en-US-offline.msi" "$wo\Installer\PulseTerm_${ver}_x64_en-US-offline.msi"
Write-Readme "$root\packaging\README-WINDOWS.txt" "$wo\README.txt"
Write-Sums $wo

foreach ($d in @($w, $wo)) {
    $zip = Join-Path $out ((Split-Path -Leaf $d) + ".zip")
    if (Test-Path $zip) { Remove-Item $zip -Force }
    Compress-Archive -Path $d -DestinationPath $zip -CompressionLevel Optimal
}

# --- Linux build kit (source) ---
$l = Join-Path $stage "PulseTerm-$ver"
New-Item -ItemType Directory -Force $l | Out-Null
$exclude = @("node_modules", "target", "dist", "release", "release-linux", "packages", ".git", ".claude", "moba-ssh")
# Also skip archives lying in the project root (e.g. other projects' source zips).
Get-ChildItem $root -Force | Where-Object { $exclude -notcontains $_.Name -and $_.Name -notmatch '\.(zip|7z|rar|tar|tgz|gz)$' } | ForEach-Object {
    Copy-Item $_.FullName (Join-Path $l $_.Name) -Recurse -Force
}
Remove-Item (Join-Path $l "src-tauri\gen") -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $l "scripts\app-icon.png") -Force -ErrorAction SilentlyContinue
Copy-Item "$root\packaging\README-LINUX.txt" (Join-Path $l "README-LINUX.txt")
# Shell scripts must keep LF line endings.
Get-ChildItem $l -Recurse -Include *.sh | ForEach-Object {
    $t = [IO.File]::ReadAllText($_.FullName) -replace "`r`n", "`n"
    [IO.File]::WriteAllText($_.FullName, $t, (New-Object Text.UTF8Encoding $false))
}
$tgz = Join-Path $out "PulseTerm-$ver-linux-build-kit.tar.gz"
if (Test-Path $tgz) { Remove-Item $tgz -Force }
& tar.exe -czf $tgz -C $stage "PulseTerm-$ver"
if ($LASTEXITCODE -ne 0) { throw "tar failed" }

Remove-Item $stage -Recurse -Force
$sums = Get-ChildItem $out -File | Where-Object Name -ne "SHA256SUMS.txt" | Sort-Object Name | ForEach-Object {
    "{0}  {1}" -f (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLower(), $_.Name
}
[IO.File]::WriteAllLines((Join-Path $out "SHA256SUMS.txt"), $sums)
Get-ChildItem $out -File | Select-Object Name, @{n = "MB"; e = { [math]::Round($_.Length / 1MB, 1) } } | Format-Table -AutoSize
