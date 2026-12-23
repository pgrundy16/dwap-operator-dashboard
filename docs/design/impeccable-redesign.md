# Impeccable redesign (2026-12-23)

Branch `claude/project-thread-immu63`, built on `codex/m6.5-hardening` at 7894787. A design candidate to compare, not to merge until the operator picks a design. No features added and no verified requirement changed.

## View it

`npm ci && npm run dev`, then open the printed address with `/?demo=1` (synthetic data). Open the address without `?demo=1` for the sign-in screen.

## Scores

| Pass | Result |
| --- | --- |
| Critique of the starting look | 26/40 (Nielsen heuristics). Worst: booking tab content started below 725px on a 1440x900 screen. |
| Audit of the starting look | 14/20: accessibility 3, performance 3, theming 3, responsive 2, integrity 3. |
| Critique of the redesign | 27/40, one reviewer. Most findings were then fixed; it was not scored again. |

## What changed

- Light "route sheet" look with a petrol header, phone tab bar and sign-in panel. It replaces the dark console look recorded in PRODUCT.md.
- Barlow and Barlow Semi Condensed; IBM Plex Mono kept for identifiers only.
- Jobs drawn as routes (pickup dot, road, dropoff square).
- Desktop Operations: navigation in the header, compact summary band, queue and booking as full-height panes.
- Tablet: agenda instead of the seven-column week, full tab labels, stacked queue filter.
- Fixes: pipeline drawer hidden under the header on phones, under-size summary targets, two landmark warnings, an unreadable server reply now says so, a started job shows "in progress".

Details are in DESIGN.md.

## Commands

| Command | Outcome |
| --- | --- |
| init | Skipped, PRODUCT.md already exists. |
| critique, audit | Run first, scores above. |
| shape, new work, layout, typeset, colorize, bolder, quieter, distill, clarify, animate, delight, overdrive, adapt, harden, optimize, polish | Applied together in the changes above. |
| onboard | No change. |
| extract | Tokens only. |
| document | DESIGN.md rewritten. |
| live, generate | Skipped, both need the operator choosing variants interactively. |

## Left alone because they would change behaviour

- "Jobs today" and "To collect today" toggle the same filter.
- J and K do nothing while a draft is unsaved, without saying why.
- The dispatch map numbers stops 1 to 4 while the list numbers jobs 1 to 2.
- Money wording varies between revenue, owed and collected.

## Still open

- `src/theme.css` overrides `styles.css` and `pages.css`. Fold it in if this design is chosen.
- Header and summary still take much of a phone screen, and most of a phone held sideways.
- Not tested: Firefox, WebKit or Safari, real devices, screen readers, signed-in live data.
