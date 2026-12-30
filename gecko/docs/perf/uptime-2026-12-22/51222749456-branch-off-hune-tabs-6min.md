| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Hune | floorTotalMB | 505.3 | 515.3 | 96.9 | no |
| Hune | floorParentMB | 379.3 | 389.3 | 95.4 | no |
| Hune | totalMB | 651.8 | 679.6 | 118 | no |
| Hune | ghostWindows | 0 | 0 | 0 | no |
| Hune | chromeNodes | 2276 | 2276 | 0 | no |
| Hune | threads | 228 | 228 | -24.3 | no |
| Hune | handles | 2803 | 2803 | -170.6 | no |
| Hune | idleCpuPct | 2.6 | 2.6 | -1.6 | no |
| Hune | switchMs | 33.3 | 30.1 | -42.7 | no |
| Hune | wakeMs | 140.8 | 138 | -117.4 | no |
| Hune | navMs | 109 | 85.6 | -334.6 | no |
| Hune | ctrlTMs | 11 | 10.8 | -2.5 | no |
| Hune | newTabMs | 100.6 | 106.4 | 3.8 | no |
| Hune | captureMs | 0.5 | 0.5 | 0 | no |
| Hune | syncStateKB | - | - | - | no |
| Hune | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space (one space only), 1 prefs added (--prefs), trends from minute 1 (warm-up before).

- Hune: machine load 20% CPU, 13.0 GB free of 16.0 GB before, 3% CPU, 12.8 GB free of 16.0 GB after

Parent memory that grew most, Hune (MB, minute 1.3 to 6.2):

- explicit/storage/sqlite: 4.78 to 8.18 (+3.4)
- explicit/gfx/webrender: 99.55 to 99.99 (+0.4)


Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Hune | 39.2 / 40.9 | 74.5 / 89.3 | 9.4 / 11 |
