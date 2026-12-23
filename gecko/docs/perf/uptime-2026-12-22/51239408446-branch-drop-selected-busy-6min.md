| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Hune | floorTotalMB | 515.8 | 529.3 | 167.2 | no |
| Hune | floorParentMB | 388.8 | 402.1 | 165.3 | no |
| Hune | totalMB | 658.3 | 682 | 311.2 | no |
| Hune | ghostWindows | 0 | 0 | 0 | no |
| Hune | chromeNodes | 2284 | 2284 | 0 | no |
| Hune | threads | 228 | 232 | 39 | no |
| Hune | handles | 2807 | 2814 | -6.6 | no |
| Hune | idleCpuPct | 2.2 | 2.1 | 2.3 | no |
| Hune | switchMs | 20.7 | 18.7 | -26.1 | no |
| Hune | wakeMs | 96.3 | 84.8 | -147.7 | no |
| Hune | navMs | 71.5 | 63.8 | -109.3 | no |
| Hune | ctrlTMs | 10.3 | 9.7 | -6.8 | no |
| Hune | newTabMs | 75.9 | 87.2 | 128 | no |
| Hune | captureMs | 0.5 | 0.4 | -0.5 | no |
| Hune | syncStateKB | - | - | - | no |
| Hune | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space (one space only), trends from minute 1 (warm-up before).

- Hune: machine load 22% CPU, 12.9 GB free of 16.0 GB before, 4% CPU, 12.8 GB free of 16.0 GB after

Parent memory that grew most, Hune (MB, minute 1.2 to 6.2):

- explicit/storage/sqlite: 5.47 to 12.11 (+6.6)
- explicit/gfx/webrender: 99.57 to 99.98 (+0.4)


Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Hune | 22.9 / 21.5 | 47.5 / 57.9 | 7.2 / 7.8 |
