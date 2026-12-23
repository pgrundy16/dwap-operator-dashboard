# Own redesign: the board and the desk

A second visual redesign of the dashboard, made without the Impeccable skill, commands or detector, for comparison with the Impeccable version. Base: `codex/m6.5-hardening` at 7894787. Not merged and not deployed. The design system itself is in [DESIGN.md](../../DESIGN.md).

## Direction

The old look was one dark surface where the schedule, the money, the queue and the forms all had the same weight. The work has two different postures: glancing at the day, and doing the paperwork. So each page now has a dark board at the top for the day and its figures, and a bright desk below for reading and editing. Gold is kept for what the operator can act on.

## What changed

- Styles were written from scratch: `tokens.css`, `styles.css`, `pages.css`, `LoginGate.css`. IBM Plex Sans Condensed was added for names, headings and figures. Two font weights that are no longer used were removed.
- Bookings in the queue are rows with one reading order, not boxed cards. The group heading carries the status.
- The booking has its next action at the top right, beside the name, with the route added to the facts.
- "How this works" moved from the top of Operations to the foot of the queue.
- Finances has a collected and owed bar, rounder chart ticks, and sample figures in whole dollars.
- Week shows "not quoted" where it used to show $0 for a day whose bookings have no quote.

## Two display faults fixed on the way

- Pipeline on a phone: the drawer's Close and Open in Operations buttons were hidden behind the header. They are now on top. This fault is in 7894787.
- Dispatch: map pins were numbered by stop while the list was numbered by job. Both now use the job number, with a circle for pickup and a square for drop-off.

## What did not change

No API, server, Apps Script, contract or test file was edited. Actions, confirmations, validation, permissions and the demo data are as they were. The Dec 17 requests are kept: dock in the header on desktop and at the bottom on phones, no hover growth, queue filter, conflict warnings, and the numbered activity timeline.

## Evidence (2026-12-23, Linux container, Node 22)

| Check | Result |
| --- | --- |
| `npm test` | 317 tests: 315 passed, 0 failed, 2 skipped. The 2 skipped need a disposable Postgres, and the script exits 1 whenever any test is skipped. The base commit gives the same counts here. |
| `npm run test:hooks` | 32 of 32 passed |
| `npm run lint`, `format:check`, `typecheck`, `build`, `check:build` | Passed |
| `node qa/browser.js chromium` | Passed at 1440, 768, 375 and 320, including axe and sign-in |
| axe on five pages and the six booking tabs at 1440, 768 and 390 | No serious or critical findings. One moderate landmark note, also in the base markup. |
| Overflow sweep, five pages at 16 widths from 1920 to 320 | No horizontal overflow |

## Not tested

Firefox and Safari (the browsers could not be downloaded here), Node 24, real phones and tablets, screen readers, and the signed-in app with live data. The repository's workflow should cover Firefox and WebKit if a pull request is opened.
