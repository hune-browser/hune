| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Hune | floorTotalMB | 462.2 | 474.7 | 142.5 | no |
| Hune | floorParentMB | 335.9 | 348.1 | 140.1 | no |
| Hune | totalMB | 585.3 | 636.3 | 555 | no |
| Hune | ghostWindows | 0 | 0 | 0 | no |
| Hune | chromeNodes | 2215 | 2215 | 0 | no |
| Hune | threads | 229 | 233 | 15.6 | no |
| Hune | handles | 2814 | 2816 | -135 | no |
| Hune | idleCpuPct | 3 | 2.1 | -9.2 | no |
| Hune | switchMs | 27 | 27.9 | -22.1 | no |
| Hune | wakeMs | 75.2 | 77.3 | -2 | no |
| Hune | navMs | 51.4 | 54.3 | 4.4 | no |
| Hune | ctrlTMs | 16.9 | 18.5 | 6.7 | no |
| Hune | newTabMs | 51.8 | 60 | 64.5 | no |
| Hune | captureMs | 0.5 | 0.4 | -1.9 | no |
| Hune | syncStateKB | - | - | - | no |
| Hune | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space (one space only), 1 prefs added (--prefs), trends from minute 1 (warm-up before).

- Hune: machine load 9% CPU, 12.9 GB free of 16.0 GB before, 2% CPU, 13.2 GB free of 16.0 GB after

Parent memory that grew most, Hune (MB, minute 1.2 to 6.2):

- explicit/storage/sqlite: 5.71 to 9.15 (+3.4)
- explicit/gfx/webrender: 65.02 to 65.44 (+0.4)


Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Hune | 28.5 / 28.2 | 41.1 / 46 | 18.5 / 18.1 |
