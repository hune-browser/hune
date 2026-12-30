| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Firefox | floorTotalMB | 517.8 | 528.6 | 118.9 | no |
| Firefox | floorParentMB | 386.8 | 397 | 115.4 | no |
| Firefox | totalMB | 641.2 | 631.3 | -73.1 | no |
| Firefox | ghostWindows | 0 | 0 | 0 | no |
| Firefox | chromeNodes | 2082 | 2082 | 0 | no |
| Firefox | threads | 234 | 233 | -42.5 | no |
| Firefox | handles | 2850 | 2834 | -277.8 | no |
| Firefox | idleCpuPct | 1.9 | 2.4 | 7.2 | no |
| Firefox | switchMs | 22.2 | 20.8 | -17.4 | no |
| Firefox | wakeMs | 74.9 | 74 | -10.7 | no |
| Firefox | navMs | 55.9 | 57 | 14 | no |
| Firefox | ctrlTMs | 21.1 | 17.2 | -53 | no |
| Firefox | newTabMs | 108.7 | 108.9 | -27.5 | no |
| Firefox | captureMs | - | - | - | no |
| Firefox | syncStateKB | - | - | - | no |
| Firefox | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space, 301 prefs added (--prefs), trends from minute 1 (warm-up before).

- Firefox: machine load 4% CPU, 13.0 GB free of 16.0 GB before, 5% CPU, 13.0 GB free of 16.0 GB after

Parent memory that grew most, Firefox (MB, minute 1.2 to 6.2):

- explicit/storage/sqlite: 5.2 to 9.31 (+4.1)
- explicit/gfx/webrender: 88.01 to 88.42 (+0.4)
- explicit/js-non-window/zones: 28.77 to 28.92 (+0.2)
- explicit/window-objects/top(chrome:\\browser\content\browser.xhtml): 9.69 to 9.76 (+0.1)
- (browser window) active/window(chrome:\\browser\content\browser.xhtml)/dom/element-nodes: 1.92 to 1.98 (+0.1)

Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Firefox | 27.2 / 26.5 | 43.1 / 45.6 | 17 / 17.6 |
