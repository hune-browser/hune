# SPDX-License-Identifier: MPL-2.0
#
# Takes the HKCU snapshot after the installer smoke test and compares it
# with the one taken before (hune/installer/hkcu-snapshot.ps1). Exit 0 when
# identical. Run through `qa.ts step hkcu ... --retry`: a second run takes a
# new snapshot 15 s later, so a key an exiting process was still removing is
# not a failure, and a key really left behind fails twice.
#
#   pwsh -File hune/ci/hkcu-diff.ps1 -Before before.txt -After after.txt

param(
  [Parameter(Mandatory = $true)][string]$Before,
  [Parameter(Mandatory = $true)][string]$After
)
& (Join-Path $PSScriptRoot '..\installer\hkcu-snapshot.ps1') -Out $After
git diff --no-index --stat --exit-code $Before $After
exit $LASTEXITCODE
