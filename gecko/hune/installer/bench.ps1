# SPDX-License-Identifier: MPL-2.0
#
# Times how long Hune's installer takes to run, and where the time goes
# (v0.9 P8, docs/light.md "Installer run time"). For each packing variant it
# builds the setup, installs it silently per user into a scratch folder with
# Defender watching and again with the folder excluded, and uninstalls. It
# also times a plain copy of the same files, an install of the same files
# unpacked as omni.ja (when -OmniSource is given), and Firefox's own full
# installer for comparison.
#
# Runs on the CI Windows runner only (it installs under Hune's real
# application id, which would replace a real install on a PC; Defender
# exclusions need an administrator):
#
#   pwsh -File hune/installer/bench.ps1 -Iscc <ISCC.exe> -Source <Hune folder>
#       [-OmniSource <Hune folder packed with --omni>] -Out _dist/installer-bench

param(
  [Parameter(Mandatory = $true)][string]$Iscc,
  [Parameter(Mandatory = $true)][string]$Source,
  [string]$OmniSource = '',
  [Parameter(Mandatory = $true)][string]$Out
)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') {
  throw 'bench.ps1 runs on the CI runner only: it installs under the real application id.'
}
$Work = Join-Path $env:RUNNER_TEMP 'hune-bench'
New-Item -ItemType Directory -Force -Path $Work, $Out | Out-Null
$Out = (Resolve-Path $Out).Path
$rows = @()

function Count-Tree([string]$dir) {
  $items = Get-ChildItem -LiteralPath $dir -Recurse -File -Force -ErrorAction SilentlyContinue
  return @{ files = @($items).Count; mb = [math]::Round((($items | Measure-Object Length -Sum).Sum) / 1e6, 1) }
}

function Wait-Gone([string]$dir) {
  for ($i = 0; $i -lt 120 -and (Test-Path $dir); $i++) { Start-Sleep -Milliseconds 500 }
}

function Exclude([string[]]$paths, [bool]$on) {
  foreach ($p in $paths) {
    if ($on) { Add-MpPreference -ExclusionPath $p } else { Remove-MpPreference -ExclusionPath $p }
  }
}

function Add-Row([string]$name, [string]$defender, [double]$seconds, [double]$setupMb, $tree, [double]$filesSeconds) {
  $script:rows += [pscustomobject]@{
    variant = $name; defender = $defender; seconds = [math]::Round($seconds, 1)
    filesSeconds = [math]::Round($filesSeconds, 1); setupMb = $setupMb
    files = $tree.files; unpackedMb = $tree.mb
  }
  Write-Host ("{0,-28} defender {1,-8} {2,6:N1} s (files step {3,5:N1} s)  setup {4} MB  {5} files {6} MB" -f $name, $defender, $seconds, $filesSeconds, $setupMb, $tree.files, $tree.mb)
}

# Seconds Inno spent on its file entries, from its own log.
function Files-Seconds([string]$log) {
  $stamp = '^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3})'
  $start = $null; $end = $null
  foreach ($line in Get-Content -LiteralPath $log) {
    if ($line -match '-- File entries --') { $start = [datetime]::Parse(($line -replace "$stamp.*", '$1')) }
    elseif ($start -and -not $end -and $line -match '-- (Run|Icons|Registry|INI) entries --' -and $line -match $stamp) {
      $end = [datetime]::Parse($Matches[1])
    }
  }
  if ($start -and $end) { return ($end - $start).TotalSeconds }
  return -1
}

function Time-Setup([string]$name, [string]$setup, [bool]$excluded) {
  $dir = Join-Path $Work ("app-" + [guid]::NewGuid().ToString('N').Substring(0, 8))
  $log = Join-Path $Work "$name-$(if ($excluded) { 'excluded' } else { 'on' }).log"
  if ($excluded) { Exclude @($dir) $true }
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $p = Start-Process -FilePath $setup -Wait -PassThru -WindowStyle Hidden -ArgumentList @(
    '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/CURRENTUSER', "/DIR=`"$dir`"", "/LOG=`"$log`"")
  $sw.Stop()
  if ($p.ExitCode -ne 0) { throw "$name setup exited $($p.ExitCode)" }
  $tree = Count-Tree $dir
  Add-Row $name $(if ($excluded) { 'excluded' } else { 'on' }) $sw.Elapsed.TotalSeconds ([math]::Round((Get-Item $setup).Length / 1e6, 1)) $tree (Files-Seconds $log)
  Start-Process -FilePath "$dir\unins000.exe" -Wait -WindowStyle Hidden -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART'
  Wait-Gone $dir
  if ($excluded) { Exclude @($dir) $false }
}

function Build-Setup([string]$name, [string]$src, [string[]]$extra) {
  $dir = Join-Path $Work "build-$name"
  $sw = [Diagnostics.Stopwatch]::StartNew()
  & deno run -A hune/installer.ts --iscc $Iscc --source $src --out $dir @extra | Out-Host
  if ($LASTEXITCODE -ne 0) { throw "installer build $name failed" }
  Write-Host ("built {0} in {1:N0} s" -f $name, $sw.Elapsed.TotalSeconds)
  return (Join-Path $dir (Get-Content (Join-Path $dir 'installer-name.txt')))
}

$variants = @(
  @{ name = 'lzma-ultra64-solid (current)'; src = $Source; extra = @() },
  @{ name = 'lzma-ultra64-solid dict 64 MB'; src = $Source; extra = @('--dict', '65536') },
  @{ name = 'lzma-ultra64-solid dict 16 MB'; src = $Source; extra = @('--dict', '16384') },
  @{ name = 'lzma-ultra64-solid dict 4 MB'; src = $Source; extra = @('--dict', '4096') }
)
if ($OmniSource) {
  $variants += @{ name = 'omni.ja + current packing'; src = $OmniSource; extra = @() }
  $variants += @{ name = 'omni.ja + dict 16 MB'; src = $OmniSource; extra = @('--dict', '16384') }
}

# A plain copy of the same files: the floor for any installer.
foreach ($excluded in $false, $true) {
  $dir = Join-Path $Work 'copy'
  if ($excluded) { Exclude @($dir) $true }
  $sw = [Diagnostics.Stopwatch]::StartNew()
  robocopy $Source $dir /E /NFL /NDL /NJH /NJS /NP | Out-Null
  $sw.Stop()
  Add-Row 'plain copy (robocopy)' $(if ($excluded) { 'excluded' } else { 'on' }) $sw.Elapsed.TotalSeconds 0 (Count-Tree $dir) -1
  Remove-Item -Recurse -Force $dir
  if ($excluded) { Exclude @($dir) $false }
}

foreach ($v in $variants) {
  $setup = Build-Setup (($v.name -replace '[^a-z0-9]+', '-').Trim('-')) $v.src $v.extra
  foreach ($excluded in $false, $true) { Time-Setup $v.name $setup $excluded }
}

# Firefox's full installer, same runner (version is whatever Mozilla serves
# today). It installs for all users, so it needs the administrator the
# runner has.
try {
  $ff = Join-Path $Work 'firefox-setup.exe'
  Invoke-WebRequest -UseBasicParsing -OutFile $ff 'https://download.mozilla.org/?product=firefox-latest-ssl&os=win64&lang=en-US'
  foreach ($excluded in $false, $true) {
    $dir = Join-Path $Work 'ff'
    if ($excluded) { Exclude @($dir) $true }
    $sw = [Diagnostics.Stopwatch]::StartNew()
    Start-Process -FilePath $ff -Wait -WindowStyle Hidden -ArgumentList '/S', "/InstallDirectoryPath=$dir"
    $sw.Stop()
    Add-Row 'Firefox full installer' $(if ($excluded) { 'excluded' } else { 'on' }) $sw.Elapsed.TotalSeconds ([math]::Round((Get-Item $ff).Length / 1e6, 1)) (Count-Tree $dir) -1
    $helper = Join-Path $dir 'uninstall\helper.exe'
    if (Test-Path $helper) { Start-Process -FilePath $helper -Wait -WindowStyle Hidden -ArgumentList '/S' }
    Wait-Gone $dir
    if ($excluded) { Exclude @($dir) $false }
  }
} catch {
  Write-Host "Firefox comparison skipped: $_"
}

$rows | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $Out 'bench.json')
$md = @('| Variant | Defender | Total s | Files step s | Setup MB | Files | Unpacked MB |', '| --- | --- | --- | --- | --- | --- | --- |')
foreach ($r in $rows) {
  $md += "| $($r.variant) | $($r.defender) | $($r.seconds) | $($r.filesSeconds) | $($r.setupMb) | $($r.files) | $($r.unpackedMb) |"
}
$md | Set-Content -Encoding utf8 (Join-Path $Out 'bench.md')
if ($env:GITHUB_STEP_SUMMARY) { $md | Add-Content -Encoding utf8 $env:GITHUB_STEP_SUMMARY }
Get-ChildItem $Work -Filter *.log | Copy-Item -Destination $Out
