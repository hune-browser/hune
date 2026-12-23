| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Firefox | floorTotalMB | 480.8 | 491.6 | 119.8 | no |
| Firefox | floorParentMB | 348.1 | 358.7 | 117 | no |
| Firefox | totalMB | 628.2 | 636.4 | 115.1 | no |
| Firefox | ghostWindows | 0 | 0 | 0 | no |
| Firefox | chromeNodes | 2023 | 2023 | 0 | no |
| Firefox | threads | 249 | 236 | -122.1 | no |
| Firefox | handles | 2950 | 2893 | -598 | no |
| Firefox | idleCpuPct | 1.3 | 1.6 | 2.9 | no |
| Firefox | switchMs | 25.2 | 23.1 | -22.4 | no |
| Firefox | wakeMs | 52.4 | 52.7 | 5.7 | no |
| Firefox | navMs | 43.8 | 46.8 | 32.5 | no |
| Firefox | ctrlTMs | 9.9 | 12.5 | 36.6 | no |
| Firefox | newTabMs | 79.7 | 82.2 | -3.7 | no |
| Firefox | captureMs | - | - | - | no |
| Firefox | syncStateKB | - | - | - | no |
| Firefox | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space, trends from minute 1 (warm-up before).

- Firefox: machine load 3% CPU, 12.7 GB free of 16.0 GB before, 1% CPU, 12.9 GB free of 16.0 GB after

Parent memory that grew most, Firefox (MB, minute 1.2 to 6.2):

- explicit/storage/sqlite: 6.94 to 11.44 (+4.5)
- explicit/gfx/webrender: 87.03 to 87.46 (+0.4)


Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Firefox | 13.9 / 16 | 33.8 / 34.2 | 12.9 / 13.5 |
