| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Hune | floorTotalMB | 508.9 | 520.9 | 91.3 | no |
| Hune | floorParentMB | 383.2 | 394.7 | 87.8 | no |
| Hune | totalMB | 645.7 | 660.3 | 195.3 | no |
| Hune | ghostWindows | 0 | 0 | 0 | no |
| Hune | chromeNodes | 2284 | 2284 | 0 | no |
| Hune | threads | 228 | 230 | 5.5 | no |
| Hune | handles | 2801 | 2803 | -92.8 | no |
| Hune | idleCpuPct | 2.9 | 3.2 | 6.7 | no |
| Hune | switchMs | 19.7 | 19.1 | -14.3 | no |
| Hune | wakeMs | 89.8 | 92.1 | 23.4 | no |
| Hune | navMs | 67 | 67 | 3.7 | no |
| Hune | ctrlTMs | 7.3 | 8.2 | 9.7 | no |
| Hune | newTabMs | 63.1 | 68.9 | 54.2 | no |
| Hune | captureMs | 0.4 | 0.4 | 0 | no |
| Hune | syncStateKB | - | - | - | no |
| Hune | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space (one space only), trends from minute 1 (warm-up before).

- Hune: machine load 2% CPU, 12.8 GB free of 16.0 GB before, 4% CPU, 12.9 GB free of 16.0 GB after

Parent memory that grew most, Hune (MB, minute 1.2 to 6.2):

- explicit/storage/sqlite: 5.57 to 9.05 (+3.5)
- explicit/gfx/webrender: 99.58 to 99.99 (+0.4)
- explicit/window-objects/top(chrome:\\browser\content\browser.xhtml): 14.68 to 14.74 (+0.1)
- (browser window) active/window(chrome:\\browser\content\browser.xhtml)/layout/style-sets/stylist/rule-tree: 0.15 to 0.21 (+0.1)

Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Hune | 29.8 / 36.8 | 54.4 / 61.2 | 7.5 / 7.9 |
