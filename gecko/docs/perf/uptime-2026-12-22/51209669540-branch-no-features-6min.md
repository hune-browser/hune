| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Hune | floorTotalMB | 449.2 | 460.5 | 128.1 | no |
| Hune | floorParentMB | 323.9 | 334.3 | 118.8 | no |
| Hune | totalMB | 604.8 | 606.5 | -101.8 | no |
| Hune | ghostWindows | 0 | 0 | 0 | no |
| Hune | chromeNodes | 2093 | 2093 | 0 | no |
| Hune | threads | 227 | 232 | 26.1 | no |
| Hune | handles | 2783 | 2791 | 50.5 | no |
| Hune | idleCpuPct | 1.7 | 2 | 3.5 | no |
| Hune | switchMs | 35.6 | 27.2 | -70 | no |
| Hune | wakeMs | 73 | 74.7 | 27.1 | no |
| Hune | navMs | 50.1 | 53.5 | 41.7 | no |
| Hune | ctrlTMs | 15.9 | 16.6 | 1.5 | no |
| Hune | newTabMs | 50.6 | 52.7 | -25 | no |
| Hune | captureMs | - | - | - | no |
| Hune | syncStateKB | - | - | - | no |
| Hune | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space (one space only), 1 prefs added (--prefs), trends from minute 1 (warm-up before).

- Hune: machine load 1% CPU, 13.2 GB free of 16.0 GB before, 1% CPU, 13.3 GB free of 16.0 GB after

Parent memory that grew most, Hune (MB, minute 1.7 to 6.7):

- explicit/storage/sqlite: 4.08 to 5.95 (+1.9)
- explicit/gfx/webrender: 80.72 to 81.44 (+0.7)


Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Hune | 25.4 / 26.9 | 43.6 / 44.9 | 17.5 / 18.7 |
