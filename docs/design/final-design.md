# Final design: the board and the desk, light and dark

Branch `dashboard-redesign`, built on `codex/m6.5-hardening` at 7894787. Not merged and not deployed to production. The system is described in [DESIGN.md](../../DESIGN.md).

## How it was chosen

On December 23, 2026 two redesigns were made for comparison: one with the Impeccable design suite (last commit 53a7c65) and one without it (1be4704). On December 26 the operator chose the second, with these changes, all included here:

| Request | Where it is |
| --- | --- |
| Keep the original dark look, switchable with the new one | Sun or moon button in the header. The first visit follows the device setting. |
| Remove revenue and completed jobs on mobile | Header, at 720px and below. Still shown on wider screens. |
| Phone sign-in from the Impeccable redesign | Centred card, below 860px. Desktop sign-in is unchanged. |
| Keep the colour coding on jobs | Stage colour on every job in Operations, Pipeline, Week, Day, Today and Dispatch. Green and blue again in Finances. |
| Animate the status bar | Draws when a booking opens or comes into view, and fills the new stretch when it moves on. |
| Centre the filter with Active, Closed and All | One control with four equal parts on the same line. |

## What changed from the original

- Styles were written from scratch. IBM Plex Sans Condensed was added for names, headings and figures, and two unused font weights were removed.
- Bookings in the queue are rows with one reading order. The booking's next action sits beside the name, and the route joins the facts.
- "How this works" moved from the top of Operations to the foot of the queue.
- Finances has a collected and owed bar, rounder chart ticks, and sample figures in whole dollars.
- Week shows "not quoted" where it used to show $0 for a day whose bookings have no quote.
- Fixed: on phones the Pipeline drawer's Close and Open in Operations buttons were hidden behind the header. This fault is in 7894787.
- Fixed: Dispatch map pins now carry the same job numbers as the list, a circle for pickup and a square for drop-off.

## What did not change

No API, server, Apps Script or contract file was edited, and no existing test was changed. Actions, confirmations, validation, permissions and demo data are as they were. The December 17 requests are kept: dock in the header on desktop and at the bottom on phones, no hover growth, queue filter, conflict warnings, and the numbered activity timeline.

## Evidence (2026-12-26, Linux container, Node 22)

| Check | Result |
| --- | --- |
| `npm test` | 317 tests: 315 passed, 0 failed, 2 skipped. The 2 need a disposable Postgres, and the script exits 1 whenever any test is skipped. |
| `npm run test:hooks` | 34 of 34 passed, 2 of them new (`qa/look-and-journey.spec.jsx`) |
| `npm run lint`, `format:check`, `typecheck`, `build`, `check:build` | Passed |
| `node qa/browser.js chromium` | Passed at 1440, 768, 375 and 320, including axe and sign-in |
| axe, both looks, five pages and six booking tabs at 1440, 768 and 390 | 66 scans, no serious or critical findings. One moderate landmark note, also in the original. |
| Overflow sweep, five pages at 16 widths from 1920 to 320 | No horizontal overflow |
| Status bar and look button | Recorded in Chromium: draws on open, fills only the new stretch on a confirm, choice kept after reload |

## Not tested

Firefox and Safari, Node 24, real phones and tablets, screen readers, and the signed-in app with live data. Manual testing should use this branch, not 7894787.
