| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Firefox | floorTotalMB | 493.8 | 508.8 | 161.9 | no |
| Firefox | floorParentMB | 361.5 | 375.9 | 158.1 | no |
| Firefox | totalMB | 617.7 | 626 | 96.2 | no |
| Firefox | ghostWindows | 0 | 0 | 0 | no |
| Firefox | chromeNodes | 2089 | 2089 | 0 | no |
| Firefox | threads | 239 | 236 | -69.5 | no |
| Firefox | handles | 2921 | 2885 | -465 | no |
| Firefox | idleCpuPct | 1.8 | 2.4 | 6.3 | no |
| Firefox | switchMs | 26.7 | 21.6 | -49.9 | no |
| Firefox | wakeMs | 62 | 73.8 | 155.2 | no |
| Firefox | navMs | 47.7 | 55.9 | 112.8 | no |
| Firefox | ctrlTMs | 15.9 | 15.3 | 12.5 | no |
| Firefox | newTabMs | 97.1 | 106.9 | 130.3 | no |
| Firefox | captureMs | - | - | - | no |
| Firefox | syncStateKB | - | - | - | no |
| Firefox | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space, 56 prefs added (--prefs), trends from minute 1 (warm-up before).

- Firefox: machine load 9% CPU, 13.0 GB free of 16.0 GB before, 4% CPU, 13.0 GB free of 16.0 GB after

Parent memory that grew most, Firefox (MB, minute 1.2 to 6.1):

- explicit/storage/sqlite: 6.78 to 11.27 (+4.5)
- explicit/gfx/webrender: 87.05 to 87.46 (+0.4)
- explicit/js-non-window/zones: 29.71 to 29.91 (+0.2)
- explicit/window-objects/top(chrome:\\browser\content\browser.xhtml): 9.34 to 9.39 (+0.1)
- (browser window) active/window(chrome:\\browser\content\browser.xhtml)/dom/element-nodes: 1.9 to 1.96 (+0.1)

Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Firefox | 27.7 / 30 | 40.7 / 46.9 | 17.4 / 17.7 |
