# Temporary (issue #425): reads the browser's own heartbeat (lab.cfg). When it
# stops for 10 s, saves the process's CPU time, its main thread's state and
# its native stacks, four times.
param([string]$Dir, [int]$Minutes = 30)
$beat = Join-Path $Dir 'beat.txt'
$out = Join-Path $Dir 'watch.txt'
$cdb = Get-ChildItem 'C:\Program Files (x86)\Windows Kits\10\Debuggers\x64\cdb.exe' -ErrorAction SilentlyContinue
"cdb: $($cdb.FullName)" | Out-File $out -Append -Encoding utf8
$end = (Get-Date).AddMinutes($Minutes)
$seen = @{}
while ((Get-Date) -lt $end) {
  Start-Sleep -Milliseconds 1000
  if (-not (Test-Path $beat)) { continue }
  $line = Get-Content $beat -Tail 1 -ErrorAction SilentlyContinue
  if (-not $line) { continue }
  $id, $t = ($line -split ' ')[0, 1]
  $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  $gap = $now - [long]$t
  if ($gap -lt 10000) { continue }
  $p = Get-Process -Id $id -ErrorAction SilentlyContinue
  if (-not $p -or $p.ProcessName -ne 'hune') { continue }
  if ($seen["$id-$t"] -ge 4) { continue }
  $seen["$id-$t"] = 1 + $seen["$id-$t"]
  $main = $p.Threads | Sort-Object StartTime | Select-Object -First 1
  "$now pid $id silent for $gap ms, cpu $($p.TotalProcessorTime.TotalMilliseconds), main thread $($main.Id) $($main.ThreadState) $($main.WaitReason) cpu $($main.TotalProcessorTime.TotalMilliseconds), private $($p.PrivateMemorySize64 / 1MB) MB, responding $($p.Responding)" | Out-File $out -Append -Encoding utf8
  if ($cdb) { & $cdb.FullName -pv -p $id -c '~0s;kb 80;~*kb 25;q' 2>&1 | Out-File (Join-Path $Dir "stack-$id-$now.txt") -Encoding utf8 }
  Start-Sleep -Seconds 3
}
