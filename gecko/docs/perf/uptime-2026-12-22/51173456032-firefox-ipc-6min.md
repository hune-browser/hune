| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Firefox | floorTotalMB | 475.2 | 488.1 | 145 | no |
| Firefox | floorParentMB | 342.6 | 354.6 | 135.8 | no |
| Firefox | totalMB | 583.3 | 574.3 | 15.2 | no |
| Firefox | ghostWindows | 0 | 0 | 0 | no |
| Firefox | chromeNodes | 2023 | 2023 | 0 | no |
| Firefox | threads | 198 | 196 | -28.9 | no |
| Firefox | handles | 2936 | 2891 | -546.6 | no |
| Firefox | idleCpuPct | 2.3 | 1.5 | -4.5 | no |
| Firefox | switchMs | 25.4 | 27.9 | 29.1 | no |
| Firefox | wakeMs | 95.2 | 98 | 28.7 | no |
| Firefox | navMs | 74.6 | 74.2 | -8.6 | no |
| Firefox | ctrlTMs | 10.4 | 10.1 | -2.5 | no |
| Firefox | newTabMs | 77 | 75.8 | -21.5 | no |
| Firefox | captureMs | - | - | - | no |
| Firefox | syncStateKB | - | - | - | no |
| Firefox | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space, 2 prefs added (--prefs), trends from minute 1 (warm-up before).

- Firefox: machine load 1% CPU, 13.0 GB free of 16.0 GB before, 2% CPU, 13.0 GB free of 16.0 GB after

Parent memory that grew most, Firefox (MB, minute 1.2 to 6.2):

- explicit/storage/sqlite: 6.66 to 11.13 (+4.5)
- explicit/gfx/webrender: 87.02 to 87.44 (+0.4)


Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Firefox | 13.8 / 16 | 56.3 / 35.9 | 12.7 / 13.6 |
