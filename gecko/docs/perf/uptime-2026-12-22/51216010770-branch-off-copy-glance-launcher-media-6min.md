| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Hune | floorTotalMB | 502.4 | 514.9 | 155.2 | no |
| Hune | floorParentMB | 376.8 | 388.8 | 150.9 | no |
| Hune | totalMB | 636.3 | 669.4 | 394.1 | no |
| Hune | ghostWindows | 0 | 0 | 0 | no |
| Hune | chromeNodes | 2274 | 2274 | 0 | no |
| Hune | threads | 229 | 230 | -3.9 | no |
| Hune | handles | 2809 | 2811 | -85.1 | no |
| Hune | idleCpuPct | 2.5 | 2 | -10 | no |
| Hune | switchMs | 31.9 | 29.8 | -14.1 | no |
| Hune | wakeMs | 131.5 | 123.3 | -147.7 | no |
| Hune | navMs | 98.9 | 85.4 | -197.4 | no |
| Hune | ctrlTMs | 29.1 | 24.6 | -47 | no |
| Hune | newTabMs | 97.3 | 93.5 | -55.9 | no |
| Hune | captureMs | 0.5 | 0.5 | 0 | no |
| Hune | syncStateKB | - | - | - | no |
| Hune | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space (one space only), 1 prefs added (--prefs), trends from minute 1 (warm-up before).

- Hune: machine load 13% CPU, 13.0 GB free of 16.0 GB before, 1% CPU, 13.2 GB free of 16.0 GB after

Parent memory that grew most, Hune (MB, minute 1.2 to 6.2):

- explicit/storage/sqlite: 4.74 to 9.17 (+4.4)
- explicit/gfx/webrender: 99.56 to 100 (+0.4)
- explicit/window-objects/top(chrome:\\browser\content\browser.xhtml): 13.73 to 13.8 (+0.1)


Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Hune | 42.5 / 28.3 | 68.3 / 75.8 | 25.5 / 27.6 |
