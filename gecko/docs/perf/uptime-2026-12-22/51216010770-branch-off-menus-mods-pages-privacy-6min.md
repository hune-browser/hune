| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Hune | floorTotalMB | 502.7 | 511.6 | 100.4 | no |
| Hune | floorParentMB | 376 | 384.6 | 97.9 | no |
| Hune | totalMB | 658.5 | 656.2 | 6.1 | no |
| Hune | ghostWindows | 0 | 0 | 0 | no |
| Hune | chromeNodes | 2279 | 2279 | 0 | no |
| Hune | threads | 230 | 232 | -8.6 | no |
| Hune | handles | 2815 | 2815 | -177.9 | no |
| Hune | idleCpuPct | 3.1 | 2.5 | -0.2 | no |
| Hune | switchMs | 28.4 | 27.7 | 4.9 | no |
| Hune | wakeMs | 116.8 | 114.5 | -6.5 | no |
| Hune | navMs | 82.8 | 77.9 | -36.1 | no |
| Hune | ctrlTMs | 10.2 | 9.9 | -2.9 | no |
| Hune | newTabMs | 93.3 | 86.8 | -75.6 | no |
| Hune | captureMs | 0.5 | 0.5 | 0.9 | no |
| Hune | syncStateKB | - | - | - | no |
| Hune | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space (one space only), 1 prefs added (--prefs), trends from minute 1 (warm-up before).

- Hune: machine load 15% CPU, 13.2 GB free of 16.0 GB before, 1% CPU, 13.3 GB free of 16.0 GB after

Parent memory that grew most, Hune (MB, minute 1.2 to 6.2):

- explicit/storage/sqlite: 4.61 to 7.83 (+3.2)
- explicit/gfx/webrender: 99.57 to 99.99 (+0.4)


Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Hune | 31.3 / 39.2 | 70.8 / 69.7 | 9 / 9.9 |
