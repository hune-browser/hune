| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Hune | floorTotalMB | 547.2 | 552 | 16.1 | no |
| Hune | floorParentMB | 397.5 | 402.5 | 16.2 | no |
| Hune | totalMB | 742.1 | 704.3 | -167.4 | no |
| Hune | ghostWindows | 0 | 0 | 0 | no |
| Hune | chromeNodes | 2495 | 2495 | 0 | no |
| Hune | threads | 254.5 | 245.5 | -36.8 | no |
| Hune | handles | 3144.5 | 3132 | -58.2 | no |
| Hune | idleCpuPct | 2.5 | 2.1 | -1.5 | no |
| Hune | switchMs | 20.1 | 18.6 | -8.5 | no |
| Hune | wakeMs | 91.6 | 90.6 | -6 | no |
| Hune | navMs | 64 | 64.4 | -2.7 | no |
| Hune | ctrlTMs | 8.3 | 9.1 | 2.6 | no |
| Hune | newTabMs | 63.6 | 71 | 19.8 | no |
| Hune | captureMs | 0.5 | 0.3 | -0.6 | no |
| Hune | syncStateKB | - | - | - | no |
| Hune | syncClosedTabs | - | - | - | no |
| Firefox | floorTotalMB | 490 | 500 | 40.9 | no |
| Firefox | floorParentMB | 357.2 | 366.8 | 39.4 | no |
| Firefox | totalMB | 642.4 | 654.6 | 35.2 | no |
| Firefox | ghostWindows | 0 | 0 | 0 | no |
| Firefox | chromeNodes | 2023 | 2023 | 0 | no |
| Firefox | threads | 240 | 230 | -40.3 | no |
| Firefox | handles | 2911 | 2897 | -66.2 | no |
| Firefox | idleCpuPct | 2 | 1.6 | -1.5 | no |
| Firefox | switchMs | 23.5 | 21.6 | -7.9 | no |
| Firefox | wakeMs | 51.4 | 51.8 | 2 | no |
| Firefox | navMs | 43.2 | 43 | -0.5 | no |
| Firefox | ctrlTMs | 11.1 | 12.3 | 6.9 | no |
| Firefox | newTabMs | 91.6 | 81.8 | -54.7 | no |
| Firefox | captureMs | - | - | - | no |
| Firefox | syncStateKB | - | - | - | no |
| Firefox | syncClosedTabs | - | - | - | no |
| Floorp | floorTotalMB | 517.7 | 526.1 | 35.3 | no |
| Floorp | floorParentMB | 367.1 | 375.5 | 35.8 | no |
| Floorp | totalMB | 691.3 | 683.8 | -38.1 | no |
| Floorp | ghostWindows | 0 | 0 | 0 | no |
| Floorp | chromeNodes | 2516 | 2516 | 0 | no |
| Floorp | threads | 261 | 255.5 | -20.4 | no |
| Floorp | handles | 3222 | 3227 | 9.5 | no |
| Floorp | idleCpuPct | 2.6 | 2.2 | -1.6 | no |
| Floorp | switchMs | 23.5 | 23.1 | -1.4 | no |
| Floorp | wakeMs | 68.6 | 68.4 | 3.1 | no |
| Floorp | navMs | 50.1 | 50.9 | 5.5 | no |
| Floorp | ctrlTMs | 12 | 12.4 | 1.2 | no |
| Floorp | newTabMs | 51.7 | 52.8 | -4.1 | no |
| Floorp | captureMs | 0.4 | 0.3 | -0.2 | no |
| Floorp | syncStateKB | - | - | - | no |
| Floorp | syncClosedTabs | - | - | - | no |

20 min per browser, a sample every 3 min after a 10 s idle pause, at most 10 tabs per space, trends from minute 3 (warm-up before).

- Hune: machine load 2% CPU, 12.7 GB free of 16.0 GB before, 6% CPU, 13.0 GB free of 16.0 GB after
- Firefox: machine load 7% CPU, 13.0 GB free of 16.0 GB before, 1% CPU, 13.0 GB free of 16.0 GB after
- Floorp: machine load 7% CPU, 13.0 GB free of 16.0 GB before, 1% CPU, 13.0 GB free of 16.0 GB after

Parent memory that grew most, Hune (MB, minute 3.2 to 20.2):

- explicit/storage/sqlite: 5.59 to 10.67 (+5.1)
- explicit/window-objects/top(chrome:\\browser\content\browser.xhtml): 14.92 to 15.01 (+0.1)


Parent memory that grew most, Firefox (MB, minute 3.2 to 20.2):

- explicit/storage/sqlite: 7.36 to 14.57 (+7.2)
- explicit/js-non-window/zones: 28.99 to 29.14 (+0.2)


Parent memory that grew most, Floorp (MB, minute 3.2 to 20.2):

- explicit/storage/sqlite: 5.97 to 10.27 (+4.3)
- explicit/js-non-window/zones: 39.13 to 39.62 (+0.5)
- explicit/threads/stacks: 2.99 to 3.13 (+0.1)
- explicit/threads/overhead: 1.83 to 1.92 (+0.1)


Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Hune | 20.1 / 29.3 | 48.3 / 59.2 | 7.2 / 8 |
| Firefox | 13.8 / 20.5 | 31.8 / 34.9 | 13.5 / 14 |
| Floorp | 16.1 / 16.9 | 39.1 / 45 | 13.1 / 13.6 |
