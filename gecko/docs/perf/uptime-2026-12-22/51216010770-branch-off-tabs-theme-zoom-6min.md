| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Hune | floorTotalMB | 411.1 | 497.3 | 851.9 | yes |
| Hune | floorParentMB | 285.7 | 371.8 | 851.9 | yes |
| Hune | totalMB | 635.9 | 681.1 | 296.2 | no |
| Hune | ghostWindows | 0 | 0 | 0 | no |
| Hune | chromeNodes | 2257 | 2257 | 0 | no |
| Hune | threads | 228 | 232 | 29.6 | no |
| Hune | handles | 2807 | 2815 | -39 | no |
| Hune | idleCpuPct | 2.5 | 2.4 | -1 | no |
| Hune | switchMs | 20.8 | 27.9 | 47.2 | no |
| Hune | wakeMs | 97.6 | 99.9 | 22.9 | no |
| Hune | navMs | 72.2 | 71.1 | -9.8 | no |
| Hune | ctrlTMs | 5.4 | 5.5 | 0.5 | no |
| Hune | newTabMs | 79.3 | 85.6 | 25.4 | no |
| Hune | captureMs | 0.5 | 0.5 | 0 | no |
| Hune | syncStateKB | - | - | - | no |
| Hune | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space (one space only), 1 prefs added (--prefs), trends from minute 1 (warm-up before).

- Hune: machine load 3% CPU, 13.3 GB free of 16.0 GB before, 4% CPU, 13.3 GB free of 16.0 GB after

Parent memory that grew most, Hune (MB, minute 1.2 to 6.2):

- explicit/gfx/webrender: 10.98 to 82.44 (+71.5)
- explicit/storage/sqlite: 5.43 to 9.4 (+4)


Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Hune | 28 / 29 | 55 / 63.4 | 4.6 / 5.2 |
