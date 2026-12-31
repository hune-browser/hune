| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Firefox | floorTotalMB | 474.5 | 490.3 | 172 | no |
| Firefox | floorParentMB | 341.2 | 356.6 | 167.6 | no |
| Firefox | totalMB | 620.6 | 617.7 | 6.2 | no |
| Firefox | ghostWindows | 0 | 0 | 0 | no |
| Firefox | chromeNodes | 2023 | 2023 | 0 | no |
| Firefox | threads | 241 | 238 | -69.8 | no |
| Firefox | handles | 2937 | 2890 | -558.1 | no |
| Firefox | idleCpuPct | 2.2 | 2.1 | -4.3 | no |
| Firefox | switchMs | 22.9 | 21.1 | -17.8 | no |
| Firefox | wakeMs | 51.6 | 51.9 | 0.4 | no |
| Firefox | navMs | 43.4 | 48.3 | 44.6 | no |
| Firefox | ctrlTMs | 10.2 | 10.1 | -6.4 | no |
| Firefox | newTabMs | 71.3 | 70 | 62.9 | no |
| Firefox | captureMs | - | - | - | no |
| Firefox | syncStateKB | - | - | - | no |
| Firefox | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space, 2 prefs added (--prefs), trends from minute 1 (warm-up before).

- Firefox: machine load 1% CPU, 12.8 GB free of 16.0 GB before, 1% CPU, 13.0 GB free of 16.0 GB after

Parent memory that grew most, Firefox (MB, minute 1.2 to 6.1):

- explicit/storage/sqlite: 6.44 to 11.17 (+4.7)
- explicit/gfx/webrender: 87.05 to 87.46 (+0.4)


Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Firefox | 13.6 / 18.5 | 30.6 / 34.8 | 12.5 / 13.3 |
