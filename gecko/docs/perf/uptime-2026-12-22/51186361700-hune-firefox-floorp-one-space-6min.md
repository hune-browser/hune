| Browser | Metric | Start | End | Per hour | Grows |
| --- | --- | --- | --- | --- | --- |
| Hune | floorTotalMB | 509.3 | 514.6 | 80.7 | no |
| Hune | floorParentMB | 380.1 | 386.9 | 87.9 | no |
| Hune | totalMB | 613.5 | 628.9 | 263 | no |
| Hune | ghostWindows | 0 | 0 | 0 | no |
| Hune | chromeNodes | 2284 | 2284 | 0 | no |
| Hune | threads | 188 | 187 | -33.2 | no |
| Hune | handles | 2821 | 2804 | -273.5 | no |
| Hune | idleCpuPct | 2.4 | 2.7 | 5.3 | no |
| Hune | switchMs | 29.2 | 26.2 | -40 | no |
| Hune | wakeMs | 185.7 | 180.9 | -61.8 | no |
| Hune | navMs | 137 | 132.3 | -57.5 | no |
| Hune | ctrlTMs | 9.9 | 10.9 | 15.8 | no |
| Hune | newTabMs | 87.6 | 96.9 | 171.7 | no |
| Hune | captureMs | 0.6 | 0.4 | -2 | no |
| Hune | syncStateKB | - | - | - | no |
| Hune | syncClosedTabs | - | - | - | no |
| Firefox | floorTotalMB | 524.7 | 487.8 | -328 | no |
| Firefox | floorParentMB | 345.4 | 353.8 | 161.3 | no |
| Firefox | totalMB | 650.5 | 604.1 | -417.2 | no |
| Firefox | ghostWindows | 0 | 0 | 0 | no |
| Firefox | chromeNodes | 1975 | 2023 | 526.1 | no |
| Firefox | threads | 280 | 234 | -498.6 | no |
| Firefox | handles | 3575 | 2948 | -6873.6 | no |
| Firefox | idleCpuPct | 7 | 3.8 | -53.5 | no |
| Firefox | switchMs | 34.7 | 37.2 | -13.4 | no |
| Firefox | wakeMs | 133.9 | 71.2 | -671.9 | no |
| Firefox | navMs | 110.9 | 66.8 | -544.5 | no |
| Firefox | ctrlTMs | 15.4 | 14.6 | -20.9 | no |
| Firefox | newTabMs | 121.7 | 106 | -201.4 | no |
| Firefox | captureMs | - | - | - | no |
| Firefox | syncStateKB | - | - | - | no |
| Firefox | syncClosedTabs | - | - | - | no |
| Floorp | floorTotalMB | 484.5 | 494.3 | 112.4 | no |
| Floorp | floorParentMB | 357.1 | 366.6 | 107.2 | no |
| Floorp | totalMB | 648.4 | 637.3 | -119 | no |
| Floorp | ghostWindows | 0 | 0 | 0 | no |
| Floorp | chromeNodes | 2308 | 2308 | 0 | no |
| Floorp | threads | 241 | 238 | -38.6 | no |
| Floorp | handles | 2924 | 2879 | -607.4 | no |
| Floorp | idleCpuPct | 2.1 | 3.1 | 9.3 | no |
| Floorp | switchMs | 31.1 | 17.6 | -111.1 | no |
| Floorp | wakeMs | 92.2 | 90.5 | -24.5 | no |
| Floorp | navMs | 65.3 | 67.1 | 11.9 | no |
| Floorp | ctrlTMs | 15 | 15.2 | 13.7 | no |
| Floorp | newTabMs | 68.5 | 66.5 | 53.1 | no |
| Floorp | captureMs | 0.5 | 0.2 | -3.4 | no |
| Floorp | syncStateKB | - | - | - | no |
| Floorp | syncClosedTabs | - | - | - | no |

6 min per browser, a sample every 1 min after a 10 s idle pause, at most 10 tabs per space (one space only), trends from minute 1 (warm-up before).

- Hune: machine load 4% CPU, 12.7 GB free of 16.0 GB before, 9% CPU, 13.4 GB free of 16.0 GB after
- Firefox: machine load 2% CPU, 13.4 GB free of 16.0 GB before, 2% CPU, 13.0 GB free of 16.0 GB after
- Floorp: machine load 6% CPU, 13.0 GB free of 16.0 GB before, 5% CPU, 13.1 GB free of 16.0 GB after

Parent memory that grew most, Hune (MB, minute 1.2 to 6.2):

- explicit/storage/sqlite: 4.34 to 6.65 (+2.3)
- explicit/window-objects/top(chrome:\\browser\content\browser.xhtml): 13.94 to 14.59 (+0.7)
- (browser window) active/window(chrome:\\browser\content\browser.xhtml)/dom/orphan-nodes: 0.59 to 1.04 (+0.5)

Parent memory that grew most, Firefox (MB, minute 1.2 to 6.3):

- explicit/storage/sqlite: 4.36 to 10.09 (+5.7)
- explicit/window-objects/top(chrome:\\browser\content\browser.xhtml): 8.92 to 9.42 (+0.5)
- (browser window) active/window(chrome:\\browser\content\browser.xhtml)/dom/orphan-nodes: 0.46 to 0.61 (+0.1)
- (browser window) active/window(about:blank)/js-realm([System Principal], about:blank)/classes/class(Function)/objects: 0.18 to 0.3 (+0.1)
- (browser window) active/window(about:blank)/js-realm([System Principal], about:blank)/classes/class(<non-notable classes>)/objects: 0 to 0.08 (+0.1)

Parent memory that grew most, Floorp (MB, minute 1.2 to 6.2):

- explicit/storage/sqlite: 5.88 to 7.43 (+1.5)
- explicit/fog/glean: 0 to 1.03 (+1)
- explicit/gfx/webrender: 65.15 to 65.6 (+0.4)


Just before / just after a memory minimisation (5 rounds, medians, ms):

| Browser | Tab switch | Navigation | Ctrl+T |
| --- | --- | --- | --- |
| Hune | 36.6 / 34.2 | 59 / 72.8 | 9.1 / 9 |
| Firefox | 28 / 28.1 | 46.2 / 46.3 | 17.2 / 18.1 |
| Floorp | 31.3 / 30.8 | 54.9 / 56.1 | 15.9 / 16.9 |
