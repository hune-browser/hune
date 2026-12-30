| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Hune | floorTotalMB | 485.1 | 493.8 | 90 | no |
| Hune | floorParentMB | 357.7 | 366.7 | 94.3 | no |
| Hune | totalMB | 638.7 | 625.2 | -78.8 | no |
| Hune | ghostWindows | 0 | 0 | 0 | no |
| Hune | chromeNodes | 2263 | 2263 | 0 | no |
| Hune | threads | 229 | 229 | -23.4 | no |
| Hune | handles | 2815 | 2802 | -229.8 | no |
| Hune | idleCpuPct | 3.1 | 3.2 | 6.6 | no |
| Hune | switchMs | 28.1 | 23.5 | -52.4 | no |
| Hune | wakeMs | 116.2 | 115 | -4.2 | no |
| Hune | navMs | 76.9 | 79 | 15.8 | no |
| Hune | ctrlTMs | 9.4 | 9.8 | 9.1 | no |
| Hune | newTabMs | 86.7 | 99.7 | 167.5 | no |
| Hune | captureMs | 0.4 | 0.5 | 1 | no |
| Hune | syncStateKB | - | - | - | no |
| Hune | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space (one space only), 1 prefs added (--prefs), trends from minute 1 (warm-up before).

- Hune: machine load 4% CPU, 13.3 GB free of 16.0 GB before, 2% CPU, 13.3 GB free of 16.0 GB after

Parent memory that grew most, Hune (MB, minute 1.2 to 6.2):

- explicit/storage/sqlite: 5.19 to 8.52 (+3.3)
- explicit/gfx/webrender: 83.56 to 83.97 (+0.4)


Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Hune | 31.4 / 26.6 | 69.2 / 71.8 | 10.2 / 9.7 |
