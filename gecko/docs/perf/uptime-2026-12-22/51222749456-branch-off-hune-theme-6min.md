| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Hune | floorTotalMB | 481.6 | 490 | 101.1 | no |
| Hune | floorParentMB | 355.9 | 364.4 | 101.6 | no |
| Hune | totalMB | 629.9 | 628 | -125.7 | no |
| Hune | ghostWindows | 0 | 0 | 0 | no |
| Hune | chromeNodes | 2271 | 2271 | 0 | no |
| Hune | threads | 228 | 233 | 25.4 | no |
| Hune | handles | 2804 | 2812 | -81.1 | no |
| Hune | idleCpuPct | 2.7 | 2.5 | -5.7 | no |
| Hune | switchMs | 27.1 | 26.2 | -12.1 | no |
| Hune | wakeMs | 115.1 | 111.5 | -34.6 | no |
| Hune | navMs | 82.4 | 76.3 | -64.2 | no |
| Hune | ctrlTMs | 5.5 | 5.3 | -2 | no |
| Hune | newTabMs | 84.3 | 98.8 | 153.6 | no |
| Hune | captureMs | 0.5 | 0.5 | 0.5 | no |
| Hune | syncStateKB | - | - | - | no |
| Hune | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space (one space only), 1 prefs added (--prefs), trends from minute 1 (warm-up before).

- Hune: machine load 5% CPU, 12.8 GB free of 16.0 GB before, 2% CPU, 12.9 GB free of 16.0 GB after

Parent memory that grew most, Hune (MB, minute 1.2 to 6.2):

- explicit/storage/sqlite: 5.18 to 7.91 (+2.7)
- explicit/gfx/webrender: 82.02 to 82.44 (+0.4)


Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Hune | 30.3 / 30 | 65.6 / 70.7 | 5 / 6 |
