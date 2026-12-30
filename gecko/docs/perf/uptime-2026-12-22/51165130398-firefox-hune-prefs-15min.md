| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Firefox | floorTotalMB | 515.2 | 538.8 | 118.3 | no |
| Firefox | floorParentMB | 383.2 | 407.1 | 123.3 | no |
| Firefox | totalMB | 620.3 | 612.9 | 12.1 | no |
| Firefox | ghostWindows | 0 | 0 | 0 | no |
| Firefox | chromeNodes | 2082 | 2082 | 0 | no |
| Firefox | threads | 201 | 186 | -78.3 | no |
| Firefox | handles | 2873 | 2834 | -180.6 | no |
| Firefox | idleCpuPct | 1.9 | 3.6 | 3.7 | yes |
| Firefox | switchMs | 26.4 | 21.7 | -23.7 | no |
| Firefox | wakeMs | 130.9 | 129.2 | -8.8 | no |
| Firefox | navMs | 105.5 | 104.2 | -6 | no |
| Firefox | ctrlTMs | 17.6 | 17 | -2.9 | no |
| Firefox | newTabMs | 113.9 | 108.8 | -20.8 | no |
| Firefox | captureMs | - | - | - | no |
| Firefox | syncStateKB | - | - | - | no |
| Firefox | syncClosedTabs | - | - | - | no |

15 min per browser, a sample every 3 min after a 10 s idle pause, at most 10 tabs per space, 301 prefs added (--prefs), trends from minute 3 (warm-up before).

- Firefox: machine load 21% CPU, 13.1 GB free of 16.0 GB before, 5% CPU, 13.2 GB free of 16.0 GB after

Parent memory that grew most, Firefox (MB, minute 3.2 to 15.2):

- explicit/storage/sqlite: 4.74 to 7.67 (+2.9)
- explicit/js-non-window/zones: 28.56 to 29.91 (+1.4)
- explicit/window-objects/top(chrome:\\browser\content\browser.xhtml): 9.72 to 9.81 (+0.1)
- (browser window) active/window(chrome:\\browser\content\browser.xhtml)/dom/element-nodes: 1.95 to 2.05 (+0.1)

Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Firefox | 28.7 / 27.5 | 44.1 / 54.8 | 19.6 / 19 |
