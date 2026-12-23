| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Hune | floorTotalMB | 511.1 | 526.1 | 175.8 | no |
| Hune | floorParentMB | 385.7 | 400.5 | 174.3 | no |
| Hune | totalMB | 658.1 | 649.1 | -117.7 | no |
| Hune | ghostWindows | 0 | 0 | 0 | no |
| Hune | chromeNodes | 2284 | 2284 | 0 | no |
| Hune | threads | 229 | 230 | -4.3 | no |
| Hune | handles | 2808 | 2804 | -160.7 | no |
| Hune | idleCpuPct | 2.6 | 2 | -4.4 | no |
| Hune | switchMs | 20.4 | 16.6 | -43.1 | no |
| Hune | wakeMs | 93 | 93.9 | 13.9 | no |
| Hune | navMs | 67.8 | 61.5 | -57.7 | no |
| Hune | ctrlTMs | 8.7 | 8.6 | -1.4 | no |
| Hune | newTabMs | 70.3 | 66.3 | -44.6 | no |
| Hune | captureMs | 0.4 | 0.4 | 0 | no |
| Hune | syncStateKB | - | - | - | no |
| Hune | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space (one space only), trends from minute 1 (warm-up before).

- Hune: machine load 5% CPU, 12.7 GB free of 16.0 GB before, 6% CPU, 13.0 GB free of 16.0 GB after

Parent memory that grew most, Hune (MB, minute 1.2 to 6.2):

- explicit/storage/sqlite: 5.34 to 11.23 (+5.9)
- explicit/gfx/webrender: 99.55 to 99.99 (+0.4)


Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Hune | 21.2 / 23.2 | 56.6 / 54.8 | 7.4 / 8 |
