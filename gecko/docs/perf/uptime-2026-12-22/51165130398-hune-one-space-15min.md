| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Hune | floorTotalMB | 512.4 | 521.9 | 50 | no |
| Hune | floorParentMB | 384.3 | 393.9 | 55 | no |
| Hune | totalMB | 628.5 | 626.2 | 76.3 | no |
| Hune | ghostWindows | 0 | 0 | 0 | no |
| Hune | chromeNodes | 2284 | 2284 | 0 | no |
| Hune | threads | 197 | 183 | -72.3 | no |
| Hune | handles | 2848 | 2819 | -140.1 | no |
| Hune | idleCpuPct | 2.6 | 3.8 | 2.7 | no |
| Hune | switchMs | 28.9 | 29.8 | 4.6 | no |
| Hune | wakeMs | 195.5 | 191.5 | -14 | no |
| Hune | navMs | 144.1 | 143.1 | -2 | no |
| Hune | ctrlTMs | 12.1 | 10.7 | -4.5 | no |
| Hune | newTabMs | 92.6 | 92.9 | 29.7 | no |
| Hune | captureMs | 0.5 | 0.5 | 0 | no |
| Hune | syncStateKB | - | - | - | no |
| Hune | syncClosedTabs | - | - | - | no |

15 min per browser, a sample every 3 min after a 10 s idle pause, at most 10 tabs per space (one space only), trends from minute 3 (warm-up before).

- Hune: machine load 6% CPU, 12.8 GB free of 16.0 GB before, 7% CPU, 13.2 GB free of 16.0 GB after

Parent memory that grew most, Hune (MB, minute 3.2 to 15.2):

- explicit/storage/sqlite: 4.66 to 7.27 (+2.6)
- explicit/window-objects/top(chrome:\\browser\content\browser.xhtml): 14.1 to 15.59 (+1.5)
- (browser window) active/window(chrome:\\browser\content\browser.xhtml)/dom/orphan-nodes: 0.73 to 1.9 (+1.2)
- (browser window) active/window(chrome:\\browser\content\browser.xhtml)/js-realm([System Principal], about:blank)/classes/class(Object)/objects: 0.78 to 0.89 (+0.1)

Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Hune | 31.4 / 45.2 | 109.5 / 92.9 | 10 / 10.4 |
