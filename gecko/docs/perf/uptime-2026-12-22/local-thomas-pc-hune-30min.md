| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Hune | floorTotalMB | 556.7 | 563.1 | 16 | no |
| Hune | floorParentMB | 398.5 | 405.1 | 16.4 | no |
| Hune | totalMB | 674.8 | 684.9 | -46.6 | no |
| Hune | ghostWindows | 0 | 0 | 0 | no |
| Hune | chromeNodes | 2495 | 2495 | 0 | no |
| Hune | threads | 260 | 257 | -1.8 | no |
| Hune | handles | 3368 | 3367 | -1.7 | no |
| Hune | idleCpuPct | 2.1 | 3.4 | 3.7 | yes |
| Hune | switchMs | 30.7 | 31.9 | -2.9 | no |
| Hune | wakeMs | 214.4 | 234.6 | 80.4 | no |
| Hune | navMs | 153.4 | 177.8 | 62 | no |
| Hune | ctrlTMs | 12 | 12.9 | 4.2 | no |
| Hune | newTabMs | 154.7 | 103.7 | -96.5 | no |
| Hune | captureMs | 0.5 | 0.4 | -0.5 | no |
| Hune | syncStateKB | - | - | - | no |
| Hune | syncClosedTabs | - | - | - | no |

30 min per browser, a sample every 3 min after a 10 s idle pause, at most 10 tabs per space, trends from minute 3 (warm-up before).

- Hune: machine load 53% CPU, 14,2 GB free of 31,8 GB before, 74% CPU, 10,6 GB free of 31,8 GB after

Parent memory that grew most, Hune (MB, minute 3.2 to 30.2):

- explicit/storage/sqlite: 7.5 to 13.2 (+5.7)
- explicit/window-objects/top(chrome:\\browser\content\browser.xhtml): 15 to 15.6 (+0.6)
- explicit/startup-cache/data: 16.5 to 16.8 (+0.3)
- explicit/js-non-window/runtime: 20 to 20.1 (+0.1)

Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Hune | 33.2 / 36.2 | 64.3 / 89.7 | 11.5 / 10 |
