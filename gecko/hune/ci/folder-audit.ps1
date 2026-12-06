# SPDX-License-Identifier: MPL-2.0
#
# Finds which process writes into the runner's real browser folders during a
# CI job (the `real-folders` guard of hune/qa-sandbox.ts). CI only: it turns
# on Windows auditing for the job's machine, which a desktop must never get.
#
#   pwsh -File hune/ci/folder-audit.ps1 -Start    first step of the job
#   pwsh -File hune/ci/folder-audit.ps1 -Report   last step (always)
#
# -Start turns on process creation auditing (with command lines) and file
# system auditing, and puts an audit rule on %APPDATA% (whole tree) and on
# %LOCALAPPDATA% and %LOCALAPPDATA%\Mozilla (new folders only).
# -Report prints the browser folders as they are (times, owner, profile
# lists), the Firefox scheduled tasks, and from the Security log every write
# under a Mozilla folder and every process start of a browser, with times.

param([switch]$Start, [switch]$Report)
$ErrorActionPreference = 'Continue'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'folder-audit.ps1 runs on the CI only' }

$roaming = $env:APPDATA
$local = $env:LOCALAPPDATA
$watch = @("$roaming\Mozilla", "$local\Mozilla")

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

function Show-Tasks {
  Get-ScheduledTask -ErrorAction SilentlyContinue |
    Where-Object { "$($_.TaskPath)$($_.TaskName)" -match 'Mozilla|Firefox' } |
    ForEach-Object {
      $i = $_ | Get-ScheduledTaskInfo -ErrorAction SilentlyContinue
      $a = ($_.Actions | ForEach-Object { "$($_.Execute) $($_.Arguments)" }) -join ' ; '
      $t = ($_.Triggers | ForEach-Object { "$($_.CimClass.CimClassName) $($_.StartBoundary) $($_.Delay)" }) -join ' ; '
      '  {0}{1}  state {2}  last run {3:o} ({4})  next {5:o}  user {6}  run: {7}  triggers: {8}' -f `
        $_.TaskPath, $_.TaskName, $_.State, $i.LastRunTime, $i.LastTaskResult, $i.NextRunTime, $_.Principal.UserId, $a, $t
    }
}

if ($Start) {
  "[audit] start $((Get-Date).ToUniversalTime().ToString('o'))"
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
    if (-not (Test-Path $r[0])) { "[audit] $($r[0]) missing, no rule"; continue }
    try {
      $acl = Get-Acl -LiteralPath $r[0] -Audit
      $acl.AddAuditRule([System.Security.AccessControl.FileSystemAuditRule]::new(
          'Everyone', $rights, $r[1], 'None', 'Success'))
      Set-Acl -LiteralPath $r[0] -AclObject $acl
      "[audit] rule on $($r[0]) ($($r[1]))"
    } catch { "[audit] no rule on $($r[0]): $_" }
  }
  '[audit] browser folders now:'; Show-Folders
  '[audit] scheduled tasks:'; Show-Tasks
  '[audit] browser processes now:'
  Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'firefox|hune|mozilla|default-browser|maintenanceservice' } |
    ForEach-Object { '  {0} {1} parent {2} started {3:o}: {4}' -f $_.ProcessId, $_.Name, $_.ParentProcessId, $_.CreationDate.ToUniversalTime(), $_.CommandLine }
  exit 0
}

if ($Report) {
  "[audit] report $((Get-Date).ToUniversalTime().ToString('o'))"
  '[audit] browser folders now:'; Show-Folders
  '[audit] scheduled tasks:'; Show-Tasks
  $since = (Get-Date).AddHours(-3)
  '[audit] writes under a Mozilla folder (event 4663/4656):'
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
  '[audit] processes that wrote there:'; $writers.GetEnumerator() | ForEach-Object { "  $($_.Value)  $($_.Key)" }
  '[audit] browser process starts (event 4688):'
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
throw '-Start or -Report'
