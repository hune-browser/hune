| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Firefox | floorTotalMB | 470 | 482.1 | 127 | no |
| Firefox | floorParentMB | 337.4 | 348.7 | 119.3 | no |
| Firefox | totalMB | 616.8 | 617 | 10.3 | no |
| Firefox | ghostWindows | 0 | 0 | 0 | no |
| Firefox | chromeNodes | 2023 | 2023 | 0 | no |
| Firefox | threads | 239 | 236 | -69.6 | no |
| Firefox | handles | 2926 | 2891 | -411 | no |
| Firefox | idleCpuPct | 2 | 2.2 | 1.9 | no |
| Firefox | switchMs | 27.6 | 30 | 5.9 | no |
| Firefox | wakeMs | 69.1 | 70.6 | 23 | no |
| Firefox | navMs | 51.6 | 51 | 2.7 | no |
| Firefox | ctrlTMs | 14 | 13 | -6.3 | no |
| Firefox | newTabMs | 108.5 | 99.7 | -67.7 | no |
| Firefox | captureMs | - | - | - | no |
| Firefox | syncStateKB | - | - | - | no |
| Firefox | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space, 57 prefs added (--prefs), trends from minute 1 (warm-up before).

- Firefox: machine load 5% CPU, 13.0 GB free of 16.0 GB before, 5% CPU, 13.1 GB free of 16.0 GB after

Parent memory that grew most, Firefox (MB, minute 1.2 to 6.1):

- explicit/storage/sqlite: 6.26 to 8.71 (+2.5)
- explicit/gfx/webrender: 87.02 to 87.46 (+0.4)


Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Firefox | 26.6 / 27.4 | 35.7 / 41.1 | 16.2 / 16.5 |
