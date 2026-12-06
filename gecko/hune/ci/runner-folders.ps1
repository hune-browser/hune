# SPDX-License-Identifier: MPL-2.0
#
# Keeps the GitHub Windows runner's own Firefox out of the real browser
# folders the tests guard (hune/qa-sandbox.ts, `real-folders`), and shows
# who writes there. CI only: it changes the machine's scheduled tasks and
# audit policy, which a desktop must never get.
#
#   pwsh -File hune/ci/runner-folders.ps1 -Prepare   first step of the job
#   pwsh -File hune/ci/runner-folders.ps1 -Report    last step (always)
#
# Why (run 47705139645, JOURNAL.md 2026-12-06): the runner image ships
# Firefox with the scheduled task "\Mozilla\Firefox Default Browser Agent
# 308046B0AF4A39CB" (daily at 00:23, never run on a fresh machine, so
# Windows starts it a few minutes after boot). Task Scheduler (svchost)
# starts default-browser-agent.exe, which starts
# "C:\Program Files\Mozilla Firefox\firefox.exe --backgroundtask defaultagent";
# that writes AppData\Roaming\Mozilla\Firefox\profiles.ini, Background Tasks
# Profiles, Crash Reports, Pending Pings and AppData\Local\Mozilla\Firefox.
# The audit showed it as the only writer there; no Hune process wrote.
# When it ran during a guarded script, the guard failed, at random.
#
# -Prepare disables the runner's Mozilla scheduled tasks and stops their
# processes if one already started, so nothing but the tests runs a
# browser, then turns on process creation and file system auditing with an
# audit rule on %APPDATA% (whole tree), %LOCALAPPDATA% and
# %LOCALAPPDATA%\Mozilla (new folders).
# -Report prints the browser folders as they are (times, owner, profile
# lists), the Mozilla scheduled tasks, and from the Security log every
# write under a Mozilla folder and every browser process start, with times.

param([switch]$Prepare, [switch]$Report)
$ErrorActionPreference = 'Continue'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'runner-folders.ps1 runs on the CI only' }

$roaming = $env:APPDATA
$local = $env:LOCALAPPDATA
$watch = @("$roaming\Mozilla", "$local\Mozilla")
$runnerFirefox = "$env:ProgramFiles\Mozilla Firefox"

function Show-Folders {
  foreach ($w in $watch) {
    if (-not (Test-Path $w)) { "  $w (missing)"; continue }
    Get-ChildItem -LiteralPath $w -Recurse -Force -Depth 3 -ErrorAction SilentlyContinue | ForEach-Object {
      $owner = try { (Get-Acl -LiteralPath $_.FullName).Owner } catch { '?' }
      '  {0}  created {1:o}  written {2:o}  {3}' -f $_.FullName, $_.CreationTimeUtc, $_.LastWriteTimeUtc, $owner
    }
  }
  foreach ($f in @("$roaming\Mozilla\Firefox\profiles.ini", "$roaming\Mozilla\Firefox\installs.ini")) {
    if (Test-Path $f) { "  --- $f"; Get-Content -LiteralPath $f | ForEach-Object { "    $_" } }
  }
}

function Get-MozillaTasks {
  Get-ScheduledTask -ErrorAction SilentlyContinue |
    Where-Object { "$($_.TaskPath)$($_.TaskName)" -match 'Mozilla|Firefox' }
}

function Show-Tasks {
  Get-MozillaTasks | ForEach-Object {
    $i = $_ | Get-ScheduledTaskInfo -ErrorAction SilentlyContinue
    $a = ($_.Actions | ForEach-Object { "$($_.Execute) $($_.Arguments)" }) -join ' ; '
    $t = ($_.Triggers | ForEach-Object { "$($_.CimClass.CimClassName) $($_.StartBoundary)" }) -join ' ; '
    '  {0}{1}  state {2}  last run {3:o} ({4})  next {5:o}  user {6}  run: {7}  triggers: {8}' -f `
      $_.TaskPath, $_.TaskName, $_.State, $i.LastRunTime, $i.LastTaskResult, $i.NextRunTime, $_.Principal.UserId, $a, $t
  }
}

function Get-RunnerFirefox {
  Get-CimInstance Win32_Process | Where-Object {
    $_.ExecutablePath -and $_.ExecutablePath.StartsWith($runnerFirefox, [StringComparison]::OrdinalIgnoreCase)
  }
}

if ($Prepare) {
  "[runner] prepare $((Get-Date).ToUniversalTime().ToString('o'))"
  '[runner] browser folders before:'; Show-Folders
  foreach ($t in Get-MozillaTasks) {
    try {
      $t | Disable-ScheduledTask -ErrorAction Stop | Out-Null
      "[runner] disabled $($t.TaskPath)$($t.TaskName)"
    } catch { "[runner] could not disable $($t.TaskPath)$($t.TaskName): $_" }
  }
  foreach ($p in Get-RunnerFirefox) {
    "[runner] stopping $($p.ProcessId) $($p.CommandLine)"
    Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
  }
  '[runner] scheduled tasks:'; Show-Tasks

  wevtutil sl Security /ms:1073741824
  auditpol /set /subcategory:"{0CCE922B-69AE-11D9-BED3-505054503030}" /success:enable | Out-Null # Process Creation
  auditpol /set /subcategory:"{0CCE921D-69AE-11D9-BED3-505054503030}" /success:enable | Out-Null # File System
  New-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System\Audit' `
    -Name ProcessCreationIncludeCmdLine_Enabled -Value 1 -PropertyType DWord -Force | Out-Null
  $rights = [System.Security.AccessControl.FileSystemRights]'CreateFiles, CreateDirectories, AppendData, WriteAttributes, Delete'
  $rules = @(
    @($roaming, 'ContainerInherit, ObjectInherit'),
    @($local, 'None'),
    @("$local\Mozilla", 'None')
  )
  foreach ($r in $rules) {
    if (-not (Test-Path $r[0])) { continue }
    try {
      $acl = Get-Acl -LiteralPath $r[0] -Audit
      $acl.AddAuditRule([System.Security.AccessControl.FileSystemAuditRule]::new(
          'Everyone', $rights, $r[1], 'None', 'Success'))
      Set-Acl -LiteralPath $r[0] -AclObject $acl
      "[runner] audit rule on $($r[0]) ($($r[1]))"
    } catch { "[runner] no audit rule on $($r[0]): $_" }
  }
  exit 0
}

if ($Report) {
  "[runner] report $((Get-Date).ToUniversalTime().ToString('o'))"
  '[runner] browser folders now:'; Show-Folders
  '[runner] scheduled tasks:'; Show-Tasks
  $since = (Get-Date).AddHours(-3)
  '[runner] writes under a Mozilla folder (events 4663 and 4656):'
  $writers = @{}
  Get-WinEvent -FilterHashtable @{ LogName = 'Security'; Id = 4663, 4656; StartTime = $since } -ErrorAction SilentlyContinue |
    ForEach-Object {
      $x = [xml]$_.ToXml()
      $d = @{}; foreach ($n in $x.Event.EventData.Data) { $d[$n.Name] = $n.'#text' }
      if ($d.ObjectName -match '\\Mozilla') {
        '  {0:o} {1} pid {2} {3} {4} access {5}' -f $_.TimeCreated.ToUniversalTime(), $_.Id, [Convert]::ToInt64($d.ProcessId, 16), $d.ProcessName, $d.ObjectName, $d.AccessList
        $writers[$d.ProcessName] = 1 + [int]$writers[$d.ProcessName]
      }
    }
  '[runner] processes that wrote there:'
  if (-not $writers.Count) { '  none' }
  $writers.GetEnumerator() | ForEach-Object { "  $($_.Value)  $($_.Key)" }
  '[runner] browser process starts (event 4688):'
  Get-WinEvent -FilterHashtable @{ LogName = 'Security'; Id = 4688; StartTime = $since } -ErrorAction SilentlyContinue |
    ForEach-Object {
      $x = [xml]$_.ToXml()
      $d = @{}; foreach ($n in $x.Event.EventData.Data) { $d[$n.Name] = $n.'#text' }
      if ("$($d.NewProcessName) $($d.CommandLine)" -match 'firefox|mozilla|default-browser|maintenanceservice|backgroundtask') {
        '  {0:o} pid {1} {2} parent {3}: {4}' -f $_.TimeCreated.ToUniversalTime(), [Convert]::ToInt64($d.NewProcessId, 16), $d.NewProcessName, $d.ParentProcessName, $d.CommandLine
      }
    }
  exit 0
}
throw '-Prepare or -Report'
