| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Firefox | floorTotalMB | 489.9 | 497.1 | 69.4 | no |
| Firefox | floorParentMB | 358.7 | 365.2 | 62.2 | no |
| Firefox | totalMB | 620.6 | 624.4 | 34.2 | no |
| Firefox | ghostWindows | 0 | 0 | 0 | no |
| Firefox | chromeNodes | 2016 | 2016 | 0 | no |
| Firefox | threads | 234 | 235 | -25.1 | no |
| Firefox | handles | 2854 | 2842 | -255.1 | no |
| Firefox | idleCpuPct | 1.7 | 2 | 2.9 | no |
| Firefox | switchMs | 26.9 | 28.8 | 21.5 | no |
| Firefox | wakeMs | 70 | 70.3 | 8.1 | no |
| Firefox | navMs | 53.7 | 53.7 | 0.6 | no |
| Firefox | ctrlTMs | 12.6 | 12.8 | -0.5 | no |
| Firefox | newTabMs | 96.8 | 96.5 | 5.1 | no |
| Firefox | captureMs | - | - | - | no |
| Firefox | syncStateKB | - | - | - | no |
| Firefox | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space, 89 prefs added (--prefs), trends from minute 1 (warm-up before).

- Firefox: machine load 2% CPU, 13.0 GB free of 16.0 GB before, 4% CPU, 13.0 GB free of 16.0 GB after

Parent memory that grew most, Firefox (MB, minute 1.2 to 6.1):

- explicit/storage/sqlite: 5.95 to 8.68 (+2.7)
- explicit/gfx/webrender: 88.02 to 88.43 (+0.4)


Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Firefox | 27.1 / 28.7 | 41.7 / 43.7 | 17.3 / 17.4 |
