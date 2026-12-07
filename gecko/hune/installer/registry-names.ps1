# SPDX-License-Identifier: MPL-2.0
#
# Fails when anything under HKCU\Software (and any key under Software\Hune)
# is named after the engine Hune is built on (Ablaze, Floorp): the launcher's, the window skeleton's and the
# default browser agent's values are written under Software\Hune\Hune-Web
# (hune/apply.ts, rebrandRegistryNames). Run by
# .github/workflows/hune-gecko-test.yml after every start of the run, on a
# runner that has no other Floorp.
#
#   pwsh -File hune/installer/registry-names.ps1

$bad = @()
foreach ($root in 'HKCU:\Software\Ablaze', 'HKCU:\Software\Floorp') {
  if (Test-Path $root) {
    foreach ($k in @(Get-Item $root) + @(Get-ChildItem $root -Recurse -ErrorAction SilentlyContinue)) {
      $bad += "$($k.Name): $($k.GetValueNames().Count) value(s)"
    }
  }
}
# Under Software\Hune, no key is named after the engine either (the installer
# preferences key, Software\Hune\Hune-Web\Installer\<hash>, was
# Software\Hune\floorp\Installer\<hash> before RC4).
if (Test-Path 'HKCU:\Software\Hune') {
  foreach ($k in @(Get-Item 'HKCU:\Software\Hune') + @(Get-ChildItem 'HKCU:\Software\Hune' -Recurse -ErrorAction SilentlyContinue)) {
    if ($k.Name -match 'floorp|ablaze') { $bad += "$($k.Name): key named after the engine" }
    foreach ($v in $k.GetValueNames()) {
      if ($v -match 'floorp|ablaze') { $bad += "$($k.Name): value named $v" }
    }
  }
}
$engine = 'HKCU:\Software\Hune\Hune-Web'
if (Test-Path $engine) {
  $n = 0
  foreach ($k in @(Get-Item $engine) + @(Get-ChildItem $engine -Recurse -ErrorAction SilentlyContinue)) { $n += $k.GetValueNames().Count }
  Write-Host "engine state under Software\Hune\Hune-Web: $n value(s)"
} else {
  Write-Host 'nothing under Software\Hune\Hune-Web (the engine wrote no state)'
}
if ($bad.Count) {
  $bad | ForEach-Object { Write-Host "FAIL $_" }
  exit 1
}
Write-Host 'ok: no key under Software\Ablaze or Software\Floorp, none named floorp under Software\Hune'
