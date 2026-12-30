| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Hune | floorTotalMB | 546.6 | 570.6 | 45.1 | no |
| Hune | floorParentMB | 397.2 | 419.9 | 44.5 | no |
| Hune | totalMB | 683.1 | 710.8 | 24.8 | no |
| Hune | ghostWindows | 0 | 0 | 0 | no |
| Hune | chromeNodes | 2495 | 2495 | 0 | no |
| Hune | threads | 209 | 205 | -10.4 | no |
| Hune | handles | 3128 | 3124 | -15.6 | no |
| Hune | idleCpuPct | 2.8 | 2.4 | -0.8 | no |
| Hune | switchMs | 19.2 | 21.1 | 3.4 | no |
| Hune | wakeMs | 142.6 | 143.5 | 2.4 | no |
| Hune | navMs | 105.1 | 105.6 | 1.4 | no |
| Hune | ctrlTMs | 8.9 | 8.9 | 0.2 | no |
| Hune | newTabMs | 70.9 | 69.2 | 1.7 | no |
| Hune | captureMs | 0.4 | 0.4 | 0 | no |
| Hune | syncStateKB | - | - | - | no |
| Hune | syncClosedTabs | - | - | - | no |
| Firefox | floorTotalMB | 491.1 | 504.1 | 25.5 | no |
| Firefox | floorParentMB | 357.6 | 370.2 | 24.4 | no |
| Firefox | totalMB | 646 | 665.7 | 36.4 | no |
| Firefox | ghostWindows | 0 | 0 | 0 | no |
| Firefox | chromeNodes | 2023 | 2023 | 0 | no |
| Firefox | threads | 233.5 | 229 | -10.7 | no |
| Firefox | handles | 2893 | 2889 | -17.6 | no |
| Firefox | idleCpuPct | 2.1 | 1.8 | -0.3 | no |
| Firefox | switchMs | 24 | 22.6 | -2 | no |
| Firefox | wakeMs | 50.2 | 50.1 | -0.4 | no |
| Firefox | navMs | 42.1 | 42.4 | -0.3 | no |
| Firefox | ctrlTMs | 10.8 | 10.8 | -0.8 | no |
| Firefox | newTabMs | 79.9 | 77.9 | -7.8 | no |
| Firefox | captureMs | - | - | - | no |
| Firefox | syncStateKB | - | - | - | no |
| Firefox | syncClosedTabs | - | - | - | no |

45 min per browser, a sample every 3 min after a 10 s idle pause, at most 10 tabs per space, trends from minute 3 (warm-up before).

- Hune: machine load 1% CPU, 12.6 GB free of 16.0 GB before, 6% CPU, 13.0 GB free of 16.0 GB after
- Firefox: machine load 4% CPU, 13.0 GB free of 16.0 GB before, 0% CPU, 12.9 GB free of 16.0 GB after

Parent memory that grew most, Hune (MB, minute 3.2 to 45.2):

- explicit/window-objects/top(chrome:\\browser\content\browser.xhtml): 15.4 to 27.9 (+12.5)
- explicit/storage/sqlite: 5.4 to 11.1 (+5.7)
- explicit/gfx/webrender: 98.6 to 99.4 (+0.8)
- explicit/js-non-window/zones: 36.8 to 37.3 (+0.5)
- explicit/js-non-window/runtime: 19.8 to 20.1 (+0.3)

Parent memory that grew most, Firefox (MB, minute 3.2 to 45.2):

- explicit/storage/sqlite: 6.9 to 14.6 (+7.7)
- explicit/js-non-window/zones: 28.9 to 29.2 (+0.3)

Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Hune | 31.8 / 24.6 | 45.6 / 69.5 | 8.2 / 8 |
| Firefox | 13.9 / 23.5 | 33.6 / 34.9 | 12.7 / 13.4 |
