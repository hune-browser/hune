| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Hune | floorTotalMB | 465.5 | 484.4 | 213.2 | no |
| Hune | floorParentMB | 339.8 | 358.4 | 209.5 | no |
| Hune | totalMB | 593.8 | 650.4 | 727.1 | no |
| Hune | ghostWindows | 0 | 0 | 0 | no |
| Hune | chromeNodes | 2226 | 2226 | 0 | no |
| Hune | threads | 229 | 232 | -7.3 | no |
| Hune | handles | 2782 | 2792 | 73.9 | no |
| Hune | idleCpuPct | 3 | 1.9 | -11.5 | no |
| Hune | switchMs | 19 | 17.4 | -9.9 | no |
| Hune | wakeMs | 88.2 | 90.5 | 25.8 | no |
| Hune | navMs | 58.4 | 62.2 | 40.7 | no |
| Hune | ctrlTMs | 8.4 | 8.5 | 2.6 | no |
| Hune | newTabMs | 68.1 | 65.7 | -25.9 | no |
| Hune | captureMs | - | - | - | no |
| Hune | syncStateKB | - | - | - | no |
| Hune | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space (one space only), 1 prefs added (--prefs), trends from minute 1 (warm-up before).

- Hune: machine load 5% CPU, 13.2 GB free of 16.0 GB before, 5% CPU, 13.3 GB free of 16.0 GB after

Parent memory that grew most, Hune (MB, minute 1.7 to 6.7):

- explicit/storage/sqlite: 4.04 to 6.39 (+2.3)
- explicit/gfx/webrender: 83.25 to 83.99 (+0.7)


Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Hune | 31 / 30.4 | 50.8 / 55.9 | 6.9 / 7.9 |
