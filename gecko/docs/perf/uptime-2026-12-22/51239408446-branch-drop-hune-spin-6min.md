| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Hune | floorTotalMB | 511 | 521.5 | 108.5 | no |
| Hune | floorParentMB | 384.6 | 394.5 | 102.2 | no |
| Hune | totalMB | 672.5 | 661.3 | -34.8 | no |
| Hune | ghostWindows | 0 | 0 | 0 | no |
| Hune | chromeNodes | 2284 | 2284 | 0 | no |
| Hune | threads | 228 | 231 | 19.9 | no |
| Hune | handles | 2808 | 2803 | -184.5 | no |
| Hune | idleCpuPct | 2.2 | 2.9 | 6.4 | no |
| Hune | switchMs | 21.3 | 20.5 | -12 | no |
| Hune | wakeMs | 88.9 | 88.6 | -7.1 | no |
| Hune | navMs | 66.4 | 66.1 | -4.8 | no |
| Hune | ctrlTMs | 7.7 | 7.9 | 2 | no |
| Hune | newTabMs | 69.2 | 64 | -39.5 | no |
| Hune | captureMs | 0.4 | 0.5 | 1.4 | no |
| Hune | syncStateKB | - | - | - | no |
| Hune | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space (one space only), trends from minute 1 (warm-up before).

- Hune: machine load 6% CPU, 12.9 GB free of 16.0 GB before, 2% CPU, 12.9 GB free of 16.0 GB after

Parent memory that grew most, Hune (MB, minute 1.2 to 6.2):

- explicit/storage/sqlite: 5.03 to 8.16 (+3.1)
- explicit/gfx/webrender: 99.58 to 100 (+0.4)


Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Hune | 33 / 35.3 | 54.5 / 54.3 | 7.8 / 7.9 |
