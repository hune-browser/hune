| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Hune | floorTotalMB | 513.2 | 522.3 | 99.5 | no |
| Hune | floorParentMB | 386.4 | 395.6 | 99.6 | no |
| Hune | totalMB | 662 | 663.6 | -4.1 | no |
| Hune | ghostWindows | 0 | 0 | 0 | no |
| Hune | chromeNodes | 2284 | 2284 | 0 | no |
| Hune | threads | 230 | 230 | -28.1 | no |
| Hune | handles | 2824 | 2810 | -281.7 | no |
| Hune | idleCpuPct | 2.9 | 2.3 | -1.6 | no |
| Hune | switchMs | 22.4 | 21.4 | -6 | no |
| Hune | wakeMs | 103.7 | 96.5 | -64.6 | no |
| Hune | navMs | 71.7 | 70 | -6.7 | no |
| Hune | ctrlTMs | 8.4 | 9 | 7.3 | no |
| Hune | newTabMs | 72 | 74.9 | 48.9 | no |
| Hune | captureMs | 0.5 | 0.4 | -1 | no |
| Hune | syncStateKB | - | - | - | no |
| Hune | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space (one space only), 1 prefs added (--prefs), trends from minute 1 (warm-up before).

- Hune: machine load 17% CPU, 13.0 GB free of 16.0 GB before, 2% CPU, 13.1 GB free of 16.0 GB after

Parent memory that grew most, Hune (MB, minute 1.2 to 6.2):

- explicit/storage/sqlite: 5.49 to 9.47 (+4)
- explicit/window-objects/top(chrome:\\browser\content\browser.xhtml): 13.9 to 14.34 (+0.4)
- explicit/gfx/webrender: 99.58 to 99.99 (+0.4)
- (browser window) active/window(chrome:\\browser\content\browser.xhtml)/dom/orphan-nodes: 0.59 to 0.84 (+0.3)

Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Hune | 41.3 / 38.4 | 68.4 / 65.7 | 8.7 / 9.3 |
