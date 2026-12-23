| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Hune | floorTotalMB | 516.7 | 524.9 | -333.6 | no |
| Hune | floorParentMB | 390.2 | 399.2 | -328.8 | no |
| Hune | totalMB | 652.5 | 664.8 | 144.7 | no |
| Hune | ghostWindows | 0 | 0 | 0 | no |
| Hune | chromeNodes | 2284 | 2284 | 0 | no |
| Hune | threads | 237 | 231 | -57.4 | no |
| Hune | handles | 2811 | 2815 | -74.6 | no |
| Hune | idleCpuPct | 2.5 | 3 | 2.5 | no |
| Hune | switchMs | 21.2 | 21.1 | 2.4 | no |
| Hune | wakeMs | 92.4 | 92.6 | -0.4 | no |
| Hune | navMs | 70.1 | 67.4 | -28.2 | no |
| Hune | ctrlTMs | 8.3 | 8.1 | -6.6 | no |
| Hune | newTabMs | 70.2 | 70.5 | 39 | no |
| Hune | captureMs | 0.5 | 0.7 | 2.4 | no |
| Hune | syncStateKB | - | - | - | no |
| Hune | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space (one space only), trends from minute 1 (warm-up before).

- Hune: machine load 5% CPU, 12.7 GB free of 16.0 GB before, 4% CPU, 12.9 GB free of 16.0 GB after

Parent memory that grew most, Hune (MB, minute 1.2 to 6.2):

- explicit/storage/sqlite: 5.45 to 6.83 (+1.4)
- explicit/gfx/webrender: 99.58 to 100 (+0.4)


Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Hune | 33.9 / 37.4 | 51.4 / 58.6 | 7.3 / 8.1 |
