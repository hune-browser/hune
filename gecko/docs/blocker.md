# Hune's blocker

Hune blocks ads and trackers itself, without an extension, on by default
(#407). This page says what it blocks, what still gets through, where its
lists come from, and what to check when Firefox or the lists change.

## What it does

| Part | How | Where |
| --- | --- | --- |
| Requests | Gecko's own request classifier (`etp_engine`, the adblock-rust library), which Firefox ships and leaves off in its release channel, reads the filter lists kept in the profile. It runs off the main thread. | `hune/chrome/modules/HuneBlocker.sys.mjs` |
| What the ads leave | The frames and pictures that were blocked, and the boxes the lists name, are hidden. The rules are compiled into small tables in memory shared by every process; a page reads the few that concern it, without a message to another process. | `hune/chrome/actors/HuneBlockerChild.sys.mjs`, `hune/chrome/modules/HuneBlockerCore.mjs` |
| Walls | Some sites turn away people who block ads with a script written in the page. When the lists name it, on that site only, it is emptied before it runs (`remove-node-text` on scripts) or ends when it touches the name it needs (`abort-current-script`, plain names). | `HuneBlockerChild.sys.mjs`, `stop()` and `guard()` |
| YouTube's video ads | They come as data next to the video's own. A small script of Hune's, put in YouTube's pages before their scripts, takes out the data the lists name, before the player reads it ("YouTube", below). | `hune/chrome/modules/HuneVideoRules.mjs`, `HuneVideoRules.page.js`, `hune/chrome/actors/HuneVideoAds.sys.mjs` |
| Lists | Downloaded, checked and compiled in a worker that then ends. | `hune/chrome/modules/HuneBlocker.worker.mjs` |
| Launch | A page's requests to other sites wait until the rules are in place (3 s at most); the page itself is not held back. | `HuneBlocker.sys.mjs`, `hold()` |

Off for every site: Settings > Privacy & security > "Block ads and
trackers". Off for one site: the shield's switch, the same exception as
Firefox's tracking protection. Everything is Hune's own code (MPL-2.0) or
Gecko's; no code of uBlock Origin is used.

The prefs of Gecko's classifier are set on the default branch at each start:
nothing of it stays in a profile, and a value set by hand in `hune://config`
wins.

## What still gets through

- **Ads in YouTube videos.** Only a script put in the page can remove them,
  and YouTube changes often. uBlock Origin does it; Hune does not.
- Ads a site serves from its own address: Gecko's classifier only stops
  requests to other sites. Their boxes are hidden when a list names them.
- Rules that need a stand-in script (`redirect=`), a script put in the page
  (the other `+js()` rules: some walls stay), or a selector CSS does not have (`:has-text()`, `:upward()`...)
  are left out, not half applied. Pop-up windows are not blocked by the
  lists (Firefox's own pop-up blocker is on).

This is why uBlock Origin stays offered in the welcome tour.

## YouTube

The lists hold rules for YouTube, updated by their authors when it changes.
Hune applies a closed set of them, with its own code, written from the
documented syntax:

| In the lists | What Hune does |
| --- | --- |
| `set, name.path, undefined` | takes the path out of a value the page writes in its HTML |
| `json-prune, paths` | takes the paths out of what `JSON.parse` gives the page |
| `json-prune-fetch-response`, `json-prune-xhr-response` | takes the paths out of the answers whose address matches |
| `trusted-rpfr`, `trusted-replace-xhr-response`, a quoted name for another | takes that name out of the same answers |
| `nano-stb, text, delay, factor` | shortens a wait of the page of exactly that length |

What a list cannot do, whatever it says: bring code, add or change a value,
change or read what the page sends, send anything, name another site than
`VIDEO_HOSTS` (in full), repeat a slow pattern on the page's thread (a
pattern with nested or several open-ended repetitions is refused), or bring
more than 60 rules for a page. The other rules are left out, among them those
that change YouTube's requests so that it takes the page for another one:
Hune does not give a false answer to YouTube.

A bad rule can still take out something the page needs: the shield turns all
of it off for YouTube.

## With uBlock Origin

Two blockers at work would undo what the user chooses in uBlock Origin. So
when it is on, Hune's steps aside: nothing is read at launch, nothing is
downloaded. It goes on for 15 s after uBlock Origin is installed, the time it
needs to load, and comes back when uBlock Origin is turned off or removed.

Tried and left out (24 December 2026): letting Hune guard the launch so that
uBlock Origin would not hold back the first page (its setting "Suspend
network activity until all filter lists are loaded", given as off through its
managed storage). The first page was not faster, because what it waits for is
the start of the extension's own process, and three YouTube videos of four
opened with the browser showed their ads, against none with uBlock Origin as
it is.

## The lists

| List | From | Checked again after | Licence |
| --- | --- | --- | --- |
| EasyList, EasyPrivacy | `easylist.to` | 4 days | GPL-3.0-or-later or CC BY-SA 3.0-or-later |
| uBlock filters, Privacy, Badware risks | `ublockorigin.github.io` | 4 days | GPL-3.0 |
| uBlock Unbreak, Quick fixes | `ublockorigin.github.io` | 1 day | GPL-3.0 |

Each user's browser downloads them from their authors, as uBlock Origin
does; Hune ships and hosts none. The hosts see an IP address, a time and the
user agent: no cookie, no referrer, nothing about the sites visited
(`docs/connections.md`). An unchanged list answers "304" and costs nothing.

A bad list never breaks browsing:

- no answer, a page instead of a list, a list half its former size: the last
  good copy stays;
- a rule that would block nearly everything, or hide a whole page, is left
  out when compiling;
- a new build of the lists is used only once Gecko has it and it lets a few
  ordinary requests through; otherwise the former build goes on;
- lists during whose reading Hune ended twice in a row are not read again
  until one of them changes;
- no list at all (first start without a network): pages open, nothing is
  blocked, Settings says so, and Hune tries again every 10 minutes.

## Risks and upkeep

- **Prefs named "test".** Mozilla gives the classifier other lists only
  through `privacy.trackingprotection.content.protection.test_list_urls`,
  and says builds should not enable it. A Firefox update can rename or drop
  it. The checks `blocker*` fail then; Hune goes on without its blocker and
  Settings says there are no lists. Run them before every runtime
  update (`docs/upstream.md`).
- **Firefox's own blocker.** Mozilla mirrors its tracking protection onto the
  same prefs in Nightly (`content.mirror.mode`) and turns the classic
  classifier off there. Hune pins both off (`hune/prefs/hune.js`): look at
  them again at each update.
- **Sites that break.** The shield turns the blocker off for the site. A rule
  at fault is fixed by the lists' authors; Hune has no list of its own.
- **Lists.** The addresses are in `LISTS` (`HuneBlockerCore.mjs`). If one
  moves, the last copy goes on until a Hune update.

## Checks

`hune/blocker_test.ts` and `hune/video_rules_test.ts` (the lists' syntax,
YouTube's script), and in the browser, on made-up
pages and lists only (`hune/qa-blocker.ts`): `blocker`, `blocker-launch`,
`blocker-lists`, `blocker-ublock`, `blocker-video` (`hune/qa-blocker-video.ts`). Every other check runs with the blocker on
and no list, so that CI does not download them hundreds of times.

`hune/blocker-bench.ts` compares nothing, uBlock Origin, both and Hune's
blocker, in turn (CI: "Browser bench", mode `blocker`): first page at launch, cost of a request, memory, public
sites, pages that blockers break, YouTube.
