---
name: DWAP Operator Dashboard
description: A dispatch board above a work desk, in a light and a dark look, for quoting, scheduling, confirming and closing service bookings.
colors:
  board: "#0f2a31"
  board-raised: "#1a3a42"
  board-text: "#f3f7f7"
  desk: "#e9eeee"
  surface: "#ffffff"
  surface-2: "#f3f6f6"
  line: "#d6dede"
  line-strong: "#aebcbd"
  field-border: "#74868a"
  text: "#12262b"
  soft: "#2f454b"
  muted: "#4f6267"
  gold: "#f5bf1f"
  gold-hover: "#ffd047"
  gold-ink: "#1b1602"
  gold-text: "#6f4d00"
  gold-soft: "#fcf0c8"
  green: "#17683f"
  green-fill: "#2b9a61"
  green-soft: "#dcefe4"
  blue: "#1d549f"
  blue-fill: "#3176d6"
  blue-soft: "#dfe9f8"
  red: "#a5261c"
  red-soft: "#fae3e0"
  focus: "#0f5c6e"
typography:
  display:
    fontFamily: "IBM Plex Sans Condensed, Plex Condensed Stand-in, Arial Narrow, system-ui, sans-serif"
    fontSize: "2.5333rem"
    fontWeight: 500
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "IBM Plex Sans Condensed, Plex Condensed Stand-in, Arial Narrow, system-ui, sans-serif"
    fontSize: "1.8667rem"
    fontWeight: 600
  title:
    fontFamily: "IBM Plex Sans Condensed, Plex Condensed Stand-in, Arial Narrow, system-ui, sans-serif"
    fontSize: "1.2rem"
    fontWeight: 600
  body:
    fontFamily: "IBM Plex Sans, Plex Stand-in, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "IBM Plex Sans, Plex Stand-in, system-ui, sans-serif"
    fontSize: "0.9333rem"
    fontWeight: 400
  identifier:
    fontFamily: "IBM Plex Mono, ui-monospace, Menlo, Consolas, monospace"
    fontSize: "0.8rem"
    fontWeight: 400
rounded:
  sm: "3px"
  md: "5px"
  lg: "12px"
  dock: "18px"
spacing:
  space-1: "0.25rem"
  space-2: "0.5rem"
  space-3: "0.75rem"
  space-4: "1rem"
  space-5: "1.5rem"
  space-6: "2.25rem"
components:
  button-primary:
    backgroundColor: "{colors.gold}"
    textColor: "{colors.gold-ink}"
    rounded: "{rounded.md}"
    padding: "4px 1rem"
    height: "38px"
  button-primary-hover:
    backgroundColor: "{colors.gold-hover}"
    textColor: "{colors.gold-ink}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    padding: "4px 1rem"
    height: "38px"
  status-new:
    backgroundColor: "{colors.gold-soft}"
    textColor: "{colors.gold-text}"
    rounded: "{rounded.sm}"
  status-quoted:
    backgroundColor: "{colors.blue-soft}"
    textColor: "{colors.blue}"
    rounded: "{rounded.sm}"
  status-confirmed:
    backgroundColor: "{colors.green-soft}"
    textColor: "{colors.green}"
    rounded: "{rounded.sm}"
  search-field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    padding: "0 0.75rem"
---

# Design System: DWAP Operator Dashboard

## Overview

**Creative North Star: "The board and the desk."** A dispatcher looks up at a board to see the day, then down at a desk to do the paperwork. Every page is built from those two surfaces.

- **The board** is a dark petrol band, edge to edge at the top of the page. It holds what is glanced at: the header, the dock, today's schedule and the headline figures.
- **The desk** is the bright area below. It holds what is read and edited: the queue, the booking, the lanes, the tables.

In the light look, the selected booking, the open Pipeline card, pressed filters, today, the dock and the sign-in panel are the same dark material as the board.

**Two looks.** Light is the petrol board over a bright desk. Dark is the dashboard's original graphite on the same layout: what is selected is tinted gold instead. The sun or moon button in the header switches them. The first visit follows the device's own setting, then the choice is remembered in that browser (`dashboard-theme` in localStorage) and never sent anywhere. `public/theme.js` applies it before the first paint and `src/lib/useTheme.js` changes it.

## Colors

Values live in `src/tokens.css` only. The front matter above lists the light look; the dark values are in `:root[data-theme="dark"]`. `:root` is the desk. The class `.ink` re-points the same token names for the board, so a component never needs to know which surface it is on.

- **Gold** (#f5bf1f) means "you can act here": the one primary action per booking, requests waiting on the operator, money owed, and the Now line. `--gold-text` is the same signal where it must be read as words.
- **Blue** is waiting on the customer. **Green** is confirmed or settled. **Red** is an error or a conflict.
- **The One Gold Rule.** One gold button per booking. If two are gold, one is wrong.
- **The Evidence Rule.** Square verified and operator marked always look different and are always written out.
- Status is always a word as well as a colour.
- **The Stage Colour.** Every job carries its stage on its left edge, through one attribute, `data-stage`: gold is new, blue has a quote recorded, green is confirmed, grey is done, red is lost or cancelled. The same colour is used on queue rows, Pipeline lanes and cards, Week and Day blocks, the Today strip, Dispatch cards and the journey line.
- **Money.** Collected is green and owed is blue, in the Finances figures, bars and charts.
- Text uses `--green` and `--blue`. Solid marks use the livelier `--green-fill` and `--blue-fill`.

A surface painted edge to edge uses a filled `border-image`, which adds no scrollable width, over a matching `background-color`, which contrast tools can read.

## Typography

- **IBM Plex Sans Condensed** (500, 600) for customer names, headings and figures. It is the timetable cut: long names and money fit without shrinking.
- **IBM Plex Sans** (400, 500, 600) for everything that is read as a sentence or a field.
- **IBM Plex Mono** (400, 500) for identifiers and recorded timestamps only.
- No all-caps labels. The root is 93.75% (15px by default) and follows the browser setting. Nothing is below 0.8rem. Figures are tabular.
- **While Plex loads**, `Plex Stand-in` and `Plex Condensed Stand-in` hold its place. They are the device's own Arial or Helvetica scaled to the same width and height, so lines do not re-wrap when the real fonts arrive. They are not design fonts.
- **Phone fields** use `--text-field` (16px), because phones zoom the page into anything smaller. Nothing else uses it.
- Words are never broken in the middle to fit. Let the column grow or let the line wrap.
- Fonts are self-hosted in `public/fonts` (latin subset, `font-display: swap`, OFL-1.1). There are no third-party font requests.

## Layout

- Regions are separated by a line or a change of surface, not by boxes inside boxes.
- From 721px the queue and the booking sit side by side. Below that it is one screen at a time with a back control.
- Spacing uses `--space-1` to `--space-6`. Touch targets are 44px at 860px and below and on touch screens.
- Week columns are as wide as their work needs: a busy day takes room from open ones. At 896px and below, Week is a list of days.
- **The Nothing Disappears Rule.** A short window, such as a phone on its side or a laptop zoomed to 200%, gets the same content on fewer lines. Supporting detail may shorten, such as a drive estimate; figures, schedules and controls stay. Revenue and completed jobs are left off phones on purpose.

| Breakpoint | What changes |
| --- | --- |
| 1099px (68.6875em) and below | The dock moves to the bottom of the screen |
| 896px (56em) and below | Week becomes a list of days |
| 860px and below, or a touch screen | 44px targets |
| 720px (45em) and below | Phone: the queue or one booking, never both |
| 500px tall (31.25em) and below | Short window: compact board and dock |

Breakpoints are in em, so a larger browser text size moves them too. `src/lib/screen.js` holds the same widths for scripts.

**Back and Forward** move between places: a workspace, a booking open on a phone, a day in Week, an open Pipeline booking (`src/lib/usePlace.js`). The page's own back controls step back over the same history. Unsaved edits stay with the booking, and the history never names a booking.

## Elevation & Depth

Flat. Depth comes from the change between board and desk, and from lines. Shadows appear only on things that float: dialogs, menus, the Pipeline drawer and the bottom dock (`0 8px 24px var(--shadow)` for the dock). `inset` shadows are used as edges, not as depth: the stage edge and selected outlines.

## Shapes

Page regions have square corners. Things you press or pick up have a 5px radius, labels and swatches 3px, dialogs 12px and the bottom dock 18px. The one recurring mark is the stage edge, `--stage-edge` (4px), down the left of every job.

## Motion

Motion explains a change; it never decorates and never delays a save. The answer to a confirmation is sent before the sheet folds away.

- State changes take 120 to 220ms (`--fast`, `--medium`) on the one `--ease-out` curve.
- A drawn stroke takes 420ms (`--draw`): a journey stretch, the tick on finished work.
- Moves that carry something from one place to another take 200 to 380ms: a day growing out of its week, a confirmation growing out of its button, cards trading places when an order or stage changes.
- **Small screens move less.** A day grows out of its week on every screen. Its jobs fly to their places only on a desktop, not on phones or tablets. Another day on Dispatch slides in from the side it lies on.
- **The Calm Rule.** With reduced motion everything arrives at once and nothing is lost. Scripts ask `prefersCalm()` first; the route player steps from stop to stop instead of playing.
- Prefer transform and opacity. Never animate layout properties.

## Components

### Header and dock
The dock has one tile per workspace: Week, Dispatch, Operations, Pipeline, Finances. Above 1099px it sits in the header. At 1099px and below it is a bar at the bottom of the screen. In a short window its labels sit beside the icons. Tiles do not grow on hover. Header figures read label over value and are hidden on phones. The truck mark drives while bookings load.

### Buttons
Primary is gold. Secondary has a border. Quiet has neither. While a step runs, its own button says Saving, then Saved and verified or Not saved. Focus is a 2px ring that is always visible.

### Queue row
A row, not a card: name and waiting age, date, service and helpers, route, payment, then any conflict. Rows are grouped in dispatch order: Needs a quote, Awaiting deposit, Past date, Today, Upcoming, Completed, Closed. The row also shows its own status pill and stage edge.

### Booking
Name, identifier and status on the left, the one next action on the right with a sentence on what it does and does not do. Below it: the four-step journey, the facts (Scheduled, Service, Route, Payment), then six tabs. Number keys switch tabs. A done and paid booking shows a drawn tick and "Job complete, nothing left to collect" in place of a next action.

### Save bar
Sits at the bottom of the booking only when there is something to save or report: an unsaved edit (Save and Discard), a save running or just finished, or why changes are paused. Results are said here so they never cover a field. The floating message is only for when the open booking is not on the page. On phones it also carries the booking's next step, such as Record Quote and Deposit, Mark Confirmed, Mark Done or Record balance, and the same button at the top steps back to an outline. On wider screens the next step and the sentence about it stay at the top of the booking.

### Closing work and help
Lost and cancellation sits at the end of the booking's Overview, not in Activity. How this works covers it too, and its buttons carry a question mark in a gold ring.

### Phone folds
On phones the week's date controls and the four day figures on Dispatch and on a day in Week sit behind a button, closed until asked for. The header carries no month figures; Finances holds them.

### Finances period
One row at the top: previous month, the period's name, next month, and a Dates button that opens quick periods and a custom range. It opens on the month in progress. A job belongs to a period by its scheduled date, because payment dates are not recorded. What customers still owe and cash still to come are always as of today.

### Journey line
Four stretches filled to where the booking has got to, in its stage colour. It draws from the start when a booking opens or first scrolls into view. When a booking moves on, only the newly reached stretch draws, with one soft pulse. Reduced motion shows it already filled.

### Today strip
Jobs placed on a Toronto-time axis from 7 a.m. to 7 p.m. by start and length, overlaps stacked in lanes, with a gold Now line behind the blocks. On phones it is an ordered list.

### Queue filter
A menu at the end of the Active, Closed, All row: New requests, Awaiting deposit, Deposits due, Jobs today, Conflicts. It shares one state with the headline tiles, so a tile and the menu always agree.

### Search
The queue and the Pipeline share one search (`src/lib/search.js`): name, job number, service, phone however it is typed, email and both addresses. When nothing matches, say so and offer Clear search. Never show a "nothing waiting" message for a search with no result.

### Schedule conflict
A booking holds its start time plus its estimate (two hours if none). Red means a confirmed booking already holds the slot; gold means another request wants it. It shows on the queue row, the Scheduled fact, the Schedule tab (live as the date or time is typed, with a link to open the other booking), the Today strip and the confirmation sheet.

### Activity timeline
Numbered from 1, oldest first: submitted, quote recorded, invoice created, invoice sent, deposit paid, confirmed, job complete, balance paid, then any closure. Only events the record proves are listed. A customer message sits inside the event that caused it. Square evidence shows "Last checked" rather than a payment time, and operator ticks are labelled Operator marked.

### Confirmation sheet
A native dialog with Cancel focused first. It lists what the action will and will not do. It grows out of the button that opened it and folds back into it. Booking saves, stage changes and closures go through it.

### Closing a booking
The reason starts empty and must be chosen, so the record never holds a reason nobody picked. Unsaved edits are settled before the closing question is asked, not after.

### Error messages
Name the step that did not finish, then say what to do next. A write that ended without a clear answer never says "try again"; it says to refresh and check the booking first.

### Jump palette
Ctrl or Cmd+K, or the header search button. A native dialog that finds a booking by name, ID or service, a tab, or an action (Refresh, Focus mode, Search). Arrow keys move, Enter opens, Esc closes. It only navigates; nothing in it writes a record.

### Workspaces
- **Operations**: the queue and the booking. The queue draws up to 40 rows at a time. Opening a row moves the name into the booking heading on supporting browsers.
- **Pipeline**: four lanes, 40 cards a lane, then "Show more". A card opens the full booking in a drawer that covers the header on phones.
- **Week** and **Dispatch**: the schedule by day and the route for one day. Travel time is a hatched block with a text label. Map pins carry the same job numbers as the list beside the map: a circle is a pickup, a square is a drop-off. Driving with a load is a solid line, driving empty is dashed. The route player under the map moves a truck through the planned day by drag or play and outlines the current job in the list. It shows the plan and is never described as tracking.
- **Finances**: headline figures and a collected and owed bar on the board; revenue by week, money by stage and owed by week on the desk. Sample history is hatched and labelled and shown in whole dollars. Booking dates never stand in for payment dates.

### Demo chip
One chip in the header identifies demo mode. Week and Dispatch also label illustrative travel or crew data in live mode. It opens a short list of what is sample data and what is not built yet. Label individual sample metrics where they appear.

### Shared pieces
Use these instead of writing the markup or the test again.

| Piece | For |
| --- | --- |
| `SectionTitle` | The heading of a section inside a booking, with an optional line on what it is for |
| `PaymentLabel` | A booking's payment state, always with its source in words |
| `StatusPill` | A booking's stage as a word |
| `useConfirm` | Any question before a write |
| `isCalledOff`, `isFinished` (`src/lib/stages.js`) | Lost or cancelled; those plus done |
| `isPhone`, `prefersCalm` (`src/lib/screen.js`) | Screen width and reduced motion in scripts |
| `matchesSearch` (`src/lib/search.js`) | Finding a booking by typed text |

### High contrast
With Windows contrast themes the system replaces every fill. State that was a fill becomes an outline, the journey line keeps its bars, and the map keeps its own colours. Check new selected states in that mode.

### Page note
`PageNote` (and `LoadingNote`): the one-line message under a page header. Kinds: loading (status), error (alert), empty, info. Use it instead of a bare paragraph so every page announces the same way.

### Page boundary
`PageBoundary` wraps the lazily loaded pages. If one page throws, the header and dock stay and the operator sees "This page could not be shown" with a Reload button. It resets when they move to another page. BookingLoadState shows loading or retry in place of results when a workspace cannot use the booking list.

## Do's and Don'ts

### Do:
- **Do** keep all colours in `src/tokens.css`. No raw hex or rgba in the other sheets.
- **Do** write every status and payment state as words as well as colour.
- **Do** say what a step will and will not do before it writes.
- **Do** keep text at full strength. Say that something is off in words; do not fade it.
- **Do** cap long lists and offer "Show more".
- **Do** check new work at 200% zoom, with reduced motion, in both looks and in high contrast.

### Don't:
- **Don't** use gold for decoration, or put two gold buttons on one booking.
- **Don't** add all-caps labels, side stripes other than the stage edge, gradient text, glass, or boxes inside boxes.
- **Don't** put sentences in mono.
- **Don't** claim a payment is verified unless Square evidence matches the saved amounts.
- **Don't** preselect an answer that goes on the record.
- **Don't** cover a field or button with a message.
- **Don't** hide content to fit a short or zoomed window.
