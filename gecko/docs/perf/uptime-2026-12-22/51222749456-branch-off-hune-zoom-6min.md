| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Hune | floorTotalMB | 500.4 | 512.4 | 121.2 | no |
| Hune | floorParentMB | 374.7 | 387 | 124.5 | no |
| Hune | totalMB | 648.9 | 663.2 | 264.4 | no |
| Hune | ghostWindows | 0 | 0 | 0 | no |
| Hune | chromeNodes | 2279 | 2279 | 0 | no |
| Hune | threads | 228 | 231 | 15.2 | no |
| Hune | handles | 2803 | 2811 | -56.2 | no |
| Hune | idleCpuPct | 2.5 | 1.9 | -10.5 | no |
| Hune | switchMs | 32.9 | 32 | 4.3 | no |
| Hune | wakeMs | 119.5 | 126.3 | 128.9 | no |
| Hune | navMs | 82.7 | 81.3 | 5.2 | no |
| Hune | ctrlTMs | 11.8 | 10.7 | -13.5 | no |
| Hune | newTabMs | 92.5 | 99.5 | 111.5 | no |
| Hune | captureMs | 0.6 | 0.5 | -0.5 | no |
| Hune | syncStateKB | - | - | - | no |
| Hune | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space (one space only), 1 prefs added (--prefs), trends from minute 1 (warm-up before).

- Hune: machine load 3% CPU, 12.9 GB free of 16.0 GB before, 12% CPU, 13.3 GB free of 16.0 GB after

Parent memory that grew most, Hune (MB, minute 1.2 to 6.2):

- explicit/storage/sqlite: 4.92 to 8.02 (+3.1)
- explicit/gfx/webrender: 99.58 to 99.99 (+0.4)


Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Hune | 35 / 39.2 | 75.3 / 77.4 | 8.9 / 9.9 |
