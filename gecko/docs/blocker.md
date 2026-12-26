# Hune's blocker

Hune blocks ads and trackers itself, without an extension, on by default
(#407). This page says what it blocks, what still gets through, where its
lists come from, and what to check when Firefox or the lists change.

## What it does

| Part | How | Where |
| --- | --- | --- |
| Requests | Gecko's own request classifier (`etp_engine`, the adblock-rust library), which Firefox ships and leaves off in its release channel, reads the filter lists kept in the profile. It runs off the main thread. | `hune/chrome/modules/HuneBlocker.sys.mjs` |
| What the ads leave | The frames and pictures that were blocked, and the boxes the lists name, are hidden. The rules are compiled into small tables in memory shared by every process; a page reads the few that concern it, without a message to another process. | `hune/chrome/actors/HuneBlockerChild.sys.mjs`, `hune/chrome/modules/HuneBlockerCore.mjs` |
| Walls | Some sites turn away people who block ads with a script written in the page. When the lists name it, on that site only, it is emptied before it runs (`remove-node-text` on scripts) or ends when it touches the name it needs (`abort-current-script`, plain names). How far lists are trusted there: below. | `HuneBlockerChild.sys.mjs`, `stop()` and `guard()` |
| YouTube's video ads | They come as data next to the video's own. A small script of Hune's, put in YouTube's pages before their scripts, takes out the ads the lists name, before the player reads it ("YouTube", below). | `hune/chrome/modules/HuneVideoRules.mjs`, `HuneVideoRules.page.js`, `hune/chrome/actors/HuneVideoAds.sys.mjs` |
| Lists | Downloaded, checked and compiled in a worker that then ends, and tried before use. | `hune/chrome/modules/HuneBlocker.worker.mjs` |
| Launch | A page's requests to other sites wait until the rules are in place (3 s at most); the page itself is not held back. | `HuneBlocker.sys.mjs`, `hold()` |

Off for every site: Settings > Privacy & security > "Block ads and
trackers". Off for one site: the shield's switch, the same exception as
Firefox's tracking protection. Everything is Hune's own code (MPL-2.0) or
Gecko's; no code of uBlock Origin is used.

The prefs of Gecko's classifier are set on the default branch at each start:
nothing of it stays in a profile, and a value set by hand in `hune://config`
wins.

## What still gets through

- **A wait on YouTube.** The ads of its videos are taken out, but YouTube
  makes a video that had one wait before it starts: 4 to 5 s in 15 loads of
  26, 12 to 21 s in ten ("YouTube", below).
- Ads a site serves from its own address: Gecko's classifier only stops
  requests to other sites. Their boxes are hidden when a list names them.
- Rules that need a stand-in script (`redirect=`), a script put in the page
  (the other `+js()` rules: some walls stay), or a selector CSS does not have (`:has-text()`, `:upward()`...)
  are left out, not half applied. Of the rules that change a style (`:style()`),
  only one kind is applied: `margin-top` or `padding-top`, from 0 to 99 pixels,
  on a site the rule names (`roomRule`). Some pages leave room for an ad above
  themselves: 300 px on ouest-france.fr. When the list of a
  language lets a script through only to put its stand-in there (`redirect=`
  with `important`), that exception is left out with the rule: else the French
  list would let through ad scripts that EasyList blocks (Outbrain's and
  Amazon's on commentcamarche.net, Amazon's on maxisciences.com). The lists for
  everyone keep such exceptions (four in EasyPrivacy). Pop-up windows are not blocked by the
  lists (Firefox's own pop-up blocker is on).

This is why uBlock Origin stays offered in the welcome tour.

Firefox's strict tracking protection goes on beside it, with its own lists:
the check `blocker` has a tracker that only Firefox's lists name, and sees it
blocked.

## Cookie banners

Two things decide whether a site's banner shows.

**Hune's blocker lets the consent tools through** (`OWN` in
`HuneBlockerCore.mjs`, added after the lists). A site that never gets an
answer may keep a part of itself off, so a blocked banner is worse than a
banner. On 26 December 2026, of 40 large sites opened from France (a few showed only a robot check), 4 lost
theirs with 1.0.5's rules (journaldunet.com, linternaute.com,
commentcamarche.net, ldlc.com) and have it back with these:

| Let through | Why |
| --- | --- |
| `googletagmanager.com/gtm.js` | Google's tag manager loads the banner of many sites. EasyPrivacy blocks it everywhere; uBlock Origin puts a stand-in script instead, which Gecko's classifier cannot. Google gets the request (an IP address, the page's origin). Its container then runs in the page; the requests the lists name, such as Google Analytics or ads, are still blocked. |
| `collector.appconsent.io/hello`, `trustcommander.net/iab-tcfapi/tcfapi.js`, `cdn.tagcommander.com/cmp-api/cmp.js`, `cdn.privacy-mgmt.com` | Consent tools (AppConsent, Commanders Act, Sourcepoint) that the lists block in general, or on some sites, and let through on others. |
| `tra.scds.pmdstatic.net/sourcepoint/` | Prisma Media's own loader of Sourcepoint. EasyPrivacy blocks it; the lists let it through on six of its sites. This rule is for four others, where it was seen blocked on 26 December 2026: cuisineaz.com, femmeactuelle.fr, harpersbazaar.fr, hbrfrance.fr. |

A list's rule marked `important` still wins. Google's Funding Choices stays
blocked, as in uBlock Origin: it also serves the walls against ad blockers.

**"Hide cookie banners"** (Settings > Privacy & security, on by default) then
hides the banners of the common tools with a style sheet
(`theme/cookies.css`), and undoes the lock some of them put on the page. The
window is what scrolls then, never the page's body: with a scrolling box of its
own, a header made to stay at the top of the window goes away with the page.
Nothing is answered for the user. `HuneConsentChild.sys.mjs` adds the sheet
page by page: turned off from the shield, a site shows its banner. The check
is `consent` (`hune/qa-consent.ts`).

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

**What a list can take out, whatever it says:** `playerAds`, `adPlacements`
and `adSlots`, YouTube's names for the ads of a video, and the entries of a
list marked `isAd`, the ads among Shorts, whole (`AD_NAMES`); an entry whose
`isAd` is false stays. A rule that names
anything else is refused whole. The exceptions of the lists are followed,
those for every site included.

**What it cannot do:** bring code, add or change a value, touch a request,
send anything, or name another site than `VIDEO_HOSTS` (in full). It cannot
keep the page busy either: address patterns that could are refused, and so is
what goes past the limits for a page (60 rules, 120 paths, 20 that look
through a whole list or everywhere, 4 of them for `JSON.parse`).

**What the page sends.** Hune touches no request. But the page acts on what it
reads: without the ads' data it asks for no ad, and sends none of their
measures. And `json-prune` works on all the page reads with `JSON.parse`: if
it makes a copy that way of something it is about to send, the three names and
the entries marked as ads are missing from the copy too, nothing else.

The other rules are left out, among them those that change YouTube's requests
so that it takes the page for another one, and those that shorten a wait of
the page (`nano-stb`): tried on ten videos, with and without, these did not
make the video start sooner.

**Why the video waits.** Measured on 26 December 2026, on ten videos with an
ad, one PC, no account. Less than a second after the page opens, YouTube's
video server answers the player's first request with no video (105 bytes) and
an order to wait before asking again: 4 to 5 s in 15 loads of 26, 12 to 21 s
in ten, none in one. It changes from one load to the next: the same video got
4 s, then 20. The picture starts one or two seconds after that. The order
came too for the four videos opened with Hune's rules for YouTube off, while
their ad played (4 or 12 s; one load each). On the day before, over 21 videos
with an ad, the wait was longer than with uBlock Origin: 6.9 s against 3.7
(medians). The lists' rules that shorten it change what the page asks YouTube;
uBlock Origin applies them.

If YouTube's player comes to need one of those names, a video can fail: the
shield turns all of it off for YouTube, and loads the page again.

**A tab already open keeps it.** The blocker turned off in Settings, or another
one installed, while YouTube is open: that tab goes on without ads until it is
loaded again. Hune does not reload it, which would stop the video.

Other sites pay nothing for it: their processes do not read this part
(`blocker-video` checks it).

## With another ad blocker

Two blockers at work would undo what the user chooses in the other one. So
when uBlock Origin (or its Lite version), AdBlock, Adblock Plus or AdGuard is
on (`OTHERS` in `HuneBlocker.sys.mjs`), Hune's steps aside: nothing is read
at launch, nothing is downloaded. It goes on for 15 s after the other one is
installed, the time it needs to load, and comes back when the other one is
turned off or removed.

**Private windows are seen apart.** An extension runs there only if the user
allows it. Until then Hune's blocker goes on in private windows and leaves the
others: Gecko has one list of engines for each kind of window. The lists are
then kept up to date and read at launch as usual. Hune's own switch for uBlock
Origin allows it in private windows, so nothing of Hune's runs beside it.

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
| AdGuard French (holds Liste FR), for who reads French | `filters.adtidy.org` | 5 days | GPL-3.0 (Liste FR alone: CC BY-SA 3.0) |

Each user's browser downloads them from their authors, as uBlock Origin
does; Hune ships and hosts none. The hosts see an IP address, a time, the
user agent and the languages asked for (`Accept-Language`): no cookie, no
referrer, nothing about the sites visited (`docs/connections.md`). Hune does
not send back the version mark a server gives with a list (its "ETag"), which
could tell one browser from another: a list that is due is downloaded whole,
about 2 MB in all. A redirect is refused, so no other host is reached.

**The list of a language** (`lang` in `LISTS`, #478). The seven lists for
everyone are made for sites in English: on French sites the ads go but their
boxes stay, empty. The French list names them. It is used when Hune is in
French, or when French is among the languages websites are asked for
(Settings > Language), whatever the interface: who asks sites for French
reads French sites. With neither, its host is never reached.

- It comes and goes with the language, without a restart. The other lists go
  on meanwhile, and are not downloaded again. Gone, its copy is deleted.
- If it does not come, or fails its trial, the others are used without it.
- What it adds to what the hosts see: `filters.adtidy.org` (AdGuard) gets the
  same as the others, and the file asked for says that French is read, which
  `Accept-Language` already says unless French was taken out of it. As with any
  blocker, a site can find out which boxes are hidden, so which lists are used.
- Measured on 26 December 2026, with it against without: 0.21 MB more to
  download, 132,612 blocking rules against 121,283, 0.22 s against 0.19 to read
  the rules at launch, 6.3 MB against 5.7 for them in memory.
- It also hides more than ads: on commentcamarche.net the right column of the
  articles, on ouest-france.fr some blocks of its partners and of local news.
  uBlock Origin, which adds the same list in French, hides them too.

No other language has one yet: their lists were not measured.

**The first download** waits until the welcome tour's step about the blocker
was seen, or the tour closed. After an update from a version without the
blocker, it comes once the browser is idle. Until then nothing is blocked by
Hune (Firefox's own protection is at work). If only some of the lists come,
they are used, and the missing ones asked for again after 10 minutes, then 20,
40... up to 6 hours.

A bad list must not break browsing:

- no answer, a page instead of a list, over 10 MB (reading stops there), less
  than half or more than twice the length of the copy in use: that copy
  stays. Unbreak and Quick fixes, made of rules for a time, may shrink. After
  30 days without an accepted copy, the length counts no more: the list has
  really changed;
- a rule that would block nearly everything is left out when compiling. So is
  a hiding rule whose target can be the page itself, and one for every site
  that names nothing of its own (`[class]`, `div:not(.x)`), or whose brackets
  are in disorder;
- a new build is tried beside the one in use, which goes on meanwhile: Gecko
  must have read it, it must let a few ordinary requests through
  (`ORDINARY`), and its rules for every site must hide nothing of a small
  ordinary page (`ORDINARY_PAGE`; a rule Gecko cannot look for counts as one
  that hides). Only then does it block, and only then do the downloaded lists
  replace the copies on disk. If it fails, the new lists are tried one by one,
  so that a bad one does not hold back the others;
- a new list during whose reading Hune ended twice is not read again until
  its rules change; the others are. When several were new the first time, they
  are read one by one the second, to know which. The lists in use
  are counted together, in the same way. Closing Hune does not count
  (`reading.json`). Known limit: a list that passes its trial and ends Hune
  only once in use also leaves out the lists that came with it;
- no list at all (first start without a network): pages open, nothing is
  blocked, Settings says so, and Hune tries again every 10 minutes.

### What the lists' authors are trusted with

The trial is a net for mistakes, not a proof. Someone who controls a list can
still:

- **stop any request to another site and hide any part of a page**, on the
  sites a rule names, or everywhere for what the trial does not hold;
- **move a part of a page** by 0 to 99 pixels from the top, on a site the rule
  names;
- **stop scripts written in the page of a site the rule names**, its security
  code included. They cannot add or change code: a script is emptied or ends,
  nothing else. Such a rule must name a site (`shop.example`, `shop.*`);
  `com`, `co.uk` or `www.*` do nothing.

They cannot make a page send or load anything, nor read anything. The
patterns that find a script are limited, so that none takes a time that
doubles with each part of it: 500 characters at most, four choices inside
brackets (`(a|b)`) and three optional parts at most, none of either in a
repeated group, one part of free length at most and only after a word (spaces
between two letters, `a\s*b`, are not counted); scripts over 1 million
characters (100,000 for a pattern with a free part) are left alone. Many such
rules on one site can still slow its pages down. On 25 December 2026 that left
out 11 script rules of 1508, on 18 sites (transfermarkt.*, neowin.net and
minecraftskins.com among them). uBlock Origin trusts the same authors with
more.

## Risks and upkeep

- **Prefs named "test".** Mozilla gives the classifier other lists only
  through `privacy.trackingprotection.content.protection.test_list_urls`,
  and says builds should not enable it. A Firefox update can rename or drop
  it. The trial uses its twin that only marks requests
  (`content.annotation.test_list_urls`), in private windows, for a second. The checks `blocker*` fail then; Hune goes on without its blocker and
  Settings says there are no lists. Run them before every runtime
  update (`docs/upstream.md`).
- **Firefox's own blocker.** Mozilla mirrors its tracking protection onto the
  same prefs in Nightly (`content.mirror.mode`) and turns the classic
  classifier off there. Hune pins both off (`hune/prefs/hune.js`): look at
  them again at each update.
- **Sites that break.** The shield turns the blocker off for the site. A rule
  at fault is fixed by the lists' authors; Hune's own rules (`OWN`) only let
  consent tools through.
- **Lists.** The addresses are in `LISTS` (`HuneBlockerCore.mjs`). If one
  moves, the last copy goes on until a Hune update.

## Checks

`hune/blocker_test.ts` and `hune/video_rules_test.ts` (the lists' syntax,
YouTube's script), and in the browser, on made-up
pages and lists only (`hune/qa-blocker.ts`): `blocker`, `blocker-launch`,
`blocker-lists`, `blocker-tour`, `blocker-ublock`, and `blocker-video`
(`hune/qa-blocker-video.ts`). Every other check runs with the blocker on
and no list, so that CI does not download them hundreds of times.

`hune/blocker-bench.ts` compares nothing, uBlock Origin, both and Hune's
blocker, in turn (CI: "Browser bench", mode `blocker`): first page at launch, cost of a request, memory, public
sites, pages that blockers break, YouTube.
