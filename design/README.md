# Design

Everything about how Hune looks is in this folder.

| Folder | What it is | Status |
|---|---|---|
| `brand/` | Logo, brand sheet, landing mock-up, desert pictures, the first colour, type and motion values | Reference for the identity (2026-11-30) |
| `refonte/` | The interface redesign: HTML mock-ups of each screen in day and night, and `refonte.css` | Agreed and built (T0 to T12) |

## Where the colours really live

Three token files exist; each has one job.

| File | Used by | Edit it when |
|---|---|---|
| `gecko/hune/chrome/theme/tokens.css` | The browser itself (the source of truth for the interface) | You change a colour, radius or motion value of the browser |
| `site/app/tokens.css` | hunebrowser.app | You change the site |
| `design/brand/tokens.css` | `brand.html` and `landing.html` only | Almost never: it is the brand sheet's snapshot |

When the browser's tokens change, update `refonte/` mock-ups only if the
change is a design decision, and say so in the pull request.

The feeling, colours, type, shape and logo rules are in
[`AGENTS.md`](../AGENTS.md#design-direction); interface rules (alignment,
sizes, states) in [`gecko/docs/design-rules.md`](../gecko/docs/design-rules.md).
