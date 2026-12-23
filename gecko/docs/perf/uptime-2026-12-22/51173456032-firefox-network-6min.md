| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Firefox | floorTotalMB | 480.3 | 490.3 | 120.7 | no |
| Firefox | floorParentMB | 348 | 357.3 | 113.4 | no |
| Firefox | totalMB | 610.7 | 638.4 | 325.7 | no |
| Firefox | ghostWindows | 0 | 0 | 0 | no |
| Firefox | chromeNodes | 2023 | 2023 | 0 | no |
| Firefox | threads | 237 | 240 | -16.4 | no |
| Firefox | handles | 2905 | 2891 | -256.2 | no |
| Firefox | idleCpuPct | 1.5 | 1.5 | 1 | no |
| Firefox | switchMs | 24 | 23.3 | -30.3 | no |
| Firefox | wakeMs | 52 | 49.9 | -26 | no |
| Firefox | navMs | 42.1 | 42.3 | -11.2 | no |
| Firefox | ctrlTMs | 10.3 | 10.8 | 11.7 | no |
| Firefox | newTabMs | 80.1 | 83 | 63.2 | no |
| Firefox | captureMs | - | - | - | no |
| Firefox | syncStateKB | - | - | - | no |
| Firefox | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space, 13 prefs added (--prefs), trends from minute 1 (warm-up before).

- Firefox: machine load 1% CPU, 13.0 GB free of 16.0 GB before, 3% CPU, 13.0 GB free of 16.0 GB after

Parent memory that grew most, Firefox (MB, minute 1.2 to 6.1):

- explicit/storage/sqlite: 6.47 to 11.3 (+4.8)
- explicit/gfx/webrender: 87.02 to 87.46 (+0.4)


Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Firefox | 13.5 / 17.4 | 33.4 / 33.4 | 13 / 13.6 |
