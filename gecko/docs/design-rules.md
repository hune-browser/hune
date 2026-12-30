# Design rules

Rules the interface keeps, each written so it can be checked. They come from
Thomas's hand test of RC12 (`docs/prd-rc13.md`, A1): every one of them was
broken somewhere. A rule that a measurement can check has a QA check in
`hune/qa-rules.ts`, run by `hune/qa.ts` and CI; the others are checked by eye in
the hand test and in review.

The design direction itself (colours, type, shape, motion) is in
`design/brand/`; these rules are about how the pieces sit together.

| #  | Rule                                                                                                                                                                                                                                                                                                         | Checked by                                                    |
| -- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| 1  | A field and the control beside it on its row are at least **8 px** apart.                                                                                                                                                                                                                                    | `rule-field-gap`                                              |
| 2  | A control that appears on hover never covers a **status icon** (sound, sleeping).                                                                                                                                                                                                                            | `rule-hover-status`                                           |
| 3  | A progress that runs in the background is a **row of its list**, not a footnote under it.                                                                                                                                                                                                                    | hand test                                                     |
| 4  | No element keeps a transient hidden state **after its animation**.                                                                                                                                                                                                                                           | `rule-motion-settles`, `labels-after-toggle`, `labels-reveal` |
| 5  | A card has **one border**: one 1 px ring, on all four sides.                                                                                                                                                                                                                                                 | `compact-rings`                                               |
| 6  | A list inside a panel has no extra rule above its **first item**.                                                                                                                                                                                                                                            | `history-rule`                                                |
| 7  | A panel that opens from a button opens **on click**, not on hover.                                                                                                                                                                                                                                           | hand test                                                     |
| 8  | On a tab tile (icons only), **status badges** (sleep, sound) sit at the top right of the favicon and the **close chip** at its top left; a click on the chip within `--hune-close-delay` of the pointer reaching it selects the tab. A new tile icon takes a free corner (the bottom ones), never these two. | `tab-close-delay`, `rule-hover-status`                        |
| 9  | A **state** is drawn flat (a glyph, a badge); only something you can click looks like a button.                                                                                                                                                                                                              | `tab-controls` (tab rows), hand test                          |
| 10 | **Nothing moves under the pointer**: what appears on hover or with a change of state does not shift what can be clicked.                                                                                                                                                                                     | `tab-controls` (tab rows), hand test                          |
| 11 | **Hover controls in a row share one box**: same size, radius and hover tint; a destructive one is tinted rose, never a solid fill.                                                                                                                                                                           | `tab-controls` (tab rows), hand test                          |

## 1. 8 px between a field and its neighbour

What broke: the space name field touched its icon tile in the welcome tour and
the space editor (RC12).

The rule: for every text field, the nearest control on its left and on its
right, on the same row (sharing half the smaller height), not inside the field
and not around it, stands 8 px or more from the field's box. Buttons inside a
field (the address field's icons) are part of the field.

Check: `rule-field-gap` measures the top bar, the sidebar's head (address field
in the sidebar) and the space card. Pages (welcome tour, settings) follow the
same rule; their own QA checks measure their pairs.

## 2. Hover controls never cover a status icon

What broke: a tab's close button, shown on hover, hid the sound badge and the
sleeping moon (RC12, B7).

The rule: what a hover adds (a close button, a menu button) takes free room or
the place of a decoration (the favicon), never the place of something that tells
a state. In the full list the moon is a badge on the favicon like the sound
badge (#231), never an item at the row's end; in icons only, every tab, the one
in front included, shows a chip in the top left corner after the rest (rule 8),
never an x over its favicon; the badges stay drawn above it.

In the full list the tab in front keeps its x at rest, on purpose: it is the tab
you are on, and its x sits 8 px from the row's edge, like every row's, clear of
where a click aimed at the row lands. Only the x of another row waits
`--hune-close-delay-row` after the pointer arrives.

Check: `rule-hover-status` draws a tab with and without its badge, at rest and
hovered: hovered, the badge keeps at least 70 % of its pixels, the close button
is shown, and in the full list the badge's pixels and the close button do not
overlap.

## 3. A background progress is a row of its list

What broke: the import's favicon fetch was a line of small text under the list
of what is imported (RC12, C1).

The rule: work that goes on while the user does something else shows as one more
row of the list it belongs to, with the same spinner, count and check as the
other rows, and never blocks Back or Continue.

## 4. Nothing stays hidden after its motion

What broke: after switching the sidebar with its button the tab words and the
"New tab" words stayed invisible: a state meant for the length of a slide
outlived it (RC12, B1).

The rule: an attribute or class that hides or freezes something for a motion is
removed when the motion ends, by a timer as well as by the motion's own end, and
at once when the layout changes under it. 500 ms after any motion, every word of
the sidebar and the top bar that is in view is drawn at full opacity.

Check: `rule-motion-settles` runs each motion (icons only in and out, compact
mode on and off, the peek in and out, a space switch) and reads, 500 ms later,
the window's motion attributes (`hune-icons-motion`, `hune-layout-motion`,
`hune-layout-settling`, `hune-space-switching`) and the opacity of every word in
view. `labels-after-toggle` does the same for every way of switching the layout,
in a real window with a real cursor on CI. `labels-reveal` (RC14, U1: the words
still vanished for a moment as the sidebar opened) reads the words every frame,
by their opacity and their pixels: they are drawn as soon as the sidebar has its
width, and never hidden while it slides open (the sliding edge uncovers them).

## 5. A card has one border

What broke: in compact mode the page card and the side panel lost their ring on
some sides while the top bar's peek had it (RC12, B8).

The rule: a card's edge is one 1 px ring in the ring token (`--hune-card-ring`)
on all four sides, never two lines and never a side without one. A ring that a
neighbour could cover is drawn inside the card's edge. A shadow is not a border.

Check: `compact-rings` paints the ring token red for the time of a read and
counts the red pixels across each side of the page card, the peeking top bar and
the floating sidebar: exactly one on each side.

## 6. No rule above a list's first item

What broke: the history submenu started with a separator (RC12, C5).

The rule: a separator only ever stands between two groups of items; a list or a
menu never starts or ends with one, and a heading is not followed by one.

Check: `history-rule` (RC14, U6: Firefox's own separator under the hidden header
of a sub-view was still drawn) lists what draws a line between the History
submenu's top and its first item, and on CI reads the screen's rows there, by
day and at night: none.

## 7. Panels open on click

Decision recorded with Thomas (RC12, C5): a submenu or panel that opens from a
button opens when it is clicked, not when the pointer passes over it.

## 9. A state is flat, an action is a button

What broke: a sleeping tab's moon sat in a round dark chip beside a close button
with none, two styles and two sizes side by side (#231).

The rule: a state (asleep, sound, never sleeps) is a flat glyph or a small
badge, with no button box of its own. Only what a click does (close, mute, menu)
has a box, a hover and a press.

## 10. Nothing moves under the pointer

What broke: the close button sat 12 px from the row's end on the tab in front
and 6 px on the others, so it jumped sideways from row to row (#231).

The rule: one inset for a control on every row. What appears on hover or with a
change of state (a close button, a badge) comes into room that was already kept
for it and does not push, slide or cover what can be clicked.

Exception, decided with Thomas: back and forward stay hidden while they cannot
act, to save room, even though the buttons beside them then move. Do not "fix"
it.

## 11. Hover controls in a row are one family

The rule: every control that a row shows on hover has the same box (22 px square
in the full list), the same radius (7 px) and the same hover tint
(`--hune-hover` and `--hune-press` for a neutral one). A destructive one (close)
is tinted rose (`--hune-close-hover` at 22 % behind its glyph, the glyph in that
colour), never a solid fill.

Check for 9 to 11, in the full list: `tab-controls` (`hune/qa-tabctl.ts`) reads
the close button's size and end inset on the tab in front and on another row,
its hover background (a tint, not a fill), and a sleeping tab's moon (a badge on
the favicon, unchanged on hover). The tab's tooltip does not open over the close
button, and icons only keeps its corner chip: hand test.

## 12. Product taste

What has been accepted and refused in review. Whoever changes the interface,
person or agent, decides small points with this list and says what was
decided. A change to a habit needs a mock-up first (section 13).

Keep doing:

- Room for the page: thin bars and gaps, no dead space, no empty reserved
  slot that leaves an icon set in from the edge.
- Calm: the address shows the domain and a short path at rest; a destructive
  hover is a light rose tint, never a solid fill.
- Small signals: a dot or badge on an icon (bookmarked, asleep, unread), at
  its right, numbers at the bottom right; a space's name for a second after a
  switch; counts on folded folders; confirmations in one place, at the bottom.
- Direct gestures: drag a tab onto a space, wheel and right-click shortcuts.
- Colour in menus only to carry meaning; a row of small icons at the top of a
  context menu; toggles for on/off.
- Short menus: group related actions, few separators.
- Find in page is a bar docked at the bottom, never a card over the page.

Do not:

- Move or restyle what already works.
- Put bookmarks beside the address field: the row stays under it.
- Draw heavy plates or lines.
- Draw a wave anywhere but in a loading state: an icon stands alone, and an
  empty list or page is its words alone, with no drawing above them
  (`theme-errors`, `ux-pages`). The moving gust is for loading.
- Turn on by default a layout change that hides something: a setting, off.
- Stack navigation buttons or the address in the icons-only column.
- Remove "Report a problem".
- Let anything off by default show, even for a moment, at start-up.
- Leave an upstream look: every window, dialog and notice looks like Hune.

## 13. Method for an interface change

1. Start from a real capture and the code behind it; name the defects.
2. Judge with three rules: a state is drawn flat, only something clickable
   looks like a button, nothing moves under the pointer.
3. For a change of habit: one small HTML page, today beside proposed, with
   real hover, by day and by night, and a short numbered list of changes.
4. Capture after, by day and by night, with the address in the top bar and in
   the sidebar. A passing check is not enough: look at the picture.
