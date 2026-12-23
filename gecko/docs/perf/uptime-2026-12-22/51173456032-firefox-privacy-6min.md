| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Firefox | floorTotalMB | 481.6 | 492.8 | 124.2 | no |
| Firefox | floorParentMB | 348.6 | 359.6 | 122.8 | no |
| Firefox | totalMB | 612.4 | 617.3 | -6.9 | no |
| Firefox | ghostWindows | 0 | 0 | 0 | no |
| Firefox | chromeNodes | 2023 | 2023 | 0 | no |
| Firefox | threads | 240 | 239 | -42.9 | no |
| Firefox | handles | 2933 | 2892 | -512.1 | no |
| Firefox | idleCpuPct | 1.6 | 1.5 | -0.3 | no |
| Firefox | switchMs | 25.2 | 24.9 | 3.1 | no |
| Firefox | wakeMs | 58.2 | 50.9 | -85.4 | no |
| Firefox | navMs | 47.5 | 45.2 | -12.3 | no |
| Firefox | ctrlTMs | 10.7 | 10.3 | -6.7 | no |
| Firefox | newTabMs | 88 | 74.1 | -34.1 | no |
| Firefox | captureMs | - | - | - | no |
| Firefox | syncStateKB | - | - | - | no |
| Firefox | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space, 14 prefs added (--prefs), trends from minute 1 (warm-up before).

- Firefox: machine load 2% CPU, 12.9 GB free of 16.0 GB before, 5% CPU, 12.8 GB free of 16.0 GB after

Parent memory that grew most, Firefox (MB, minute 1.2 to 6.2):

- explicit/storage/sqlite: 6.91 to 13.11 (+6.2)
- explicit/gfx/webrender: 87.03 to 87.46 (+0.4)


Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Firefox | 14.2 / 18.6 | 31.4 / 36.4 | 12.8 / 13.8 |
