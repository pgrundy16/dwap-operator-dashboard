---
name: DWAP Operator Dashboard
description: A dark, dense dispatch console for quoting, scheduling, confirming and closing service bookings.
colors:
  ground: "#0b0c0d"
  surface: "#121416"
  surface-raised: "#181b1e"
  hairline: "#2a2f34"
  hairline-strong: "#444c54"
  field-border: "#68747f"
  text: "#edeff1"
  text-muted: "#98a1a9"
  text-soft: "#c4c9ce"
  text-faint: "#8c959c"
  gold: "#f5bf1f"
  gold-hover: "#ffd042"
  gold-ink: "#14110a"
  green: "#62d293"
  blue: "#74a9ff"
  red: "#ff8b82"
  red-text: "#ffd2ce"
  gold-soft: "rgba(245, 191, 31, 0.1)"
  green-soft: "rgba(98, 210, 147, 0.1)"
  blue-soft: "rgba(116, 169, 255, 0.1)"
  red-soft: "rgba(255, 139, 130, 0.1)"
typography:
  display:
    fontFamily: "IBM Plex Mono, ui-monospace, Menlo, Consolas, monospace"
    fontSize: "clamp(1.7rem, 1.4rem + 1.1vw, 2rem)"
    fontWeight: 500
    lineHeight: 1.1
  headline:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "clamp(1.4rem, 1.2rem + 0.8vw, 1.65rem)"
    fontWeight: 600
    lineHeight: 1.2
  title:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
  body:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: "0.005em"
  label:
    fontFamily: "IBM Plex Mono, ui-monospace, Menlo, Consolas, monospace"
    fontSize: "0.8rem"
    fontWeight: 400
    letterSpacing: "0.08em"
rounded:
  none: "0"
  dock: "22px"
  dock-tile: "14px"
  dock-float: "32px"
  dock-float-tile: "15px"
spacing:
  space-1: "0.25rem"
  space-2: "0.5rem"
  space-3: "0.75rem"
  space-4: "1rem"
  space-5: "1.5rem"
  space-6: "2rem"
  space-tight: "6px"
  target-touch: "44px"
  target: "40px"
  target-compact: "32px"
components:
  button-primary:
    backgroundColor: "{colors.gold}"
    textColor: "{colors.gold-ink}"
    rounded: "{rounded.none}"
    height: "40px"
  button-primary-hover:
    backgroundColor: "{colors.gold-hover}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.none}"
    height: "40px"
  job-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.none}"
    padding: "0.75rem"
  job-card-active:
    backgroundColor: "{colors.surface-raised}"
---

# Design System: DWAP Operator Dashboard

## Overview

**Creative North Star: "The Dispatch Console"**

A control-room surface for a person who quotes, schedules, confirms and closes jobs all day. Graphite panels, hairline borders, square corners and monospace figures; gold appears only where the operator can act. The sign-in screen is the one expressive moment (gold glass over a map line-drawing); the workspace behind it stays quiet and predictable. Density is deliberate: the queue and the open booking sit side by side so the next decision is never a navigation away.

Rejected on purpose: rounded friendly cards, gradient text, decorative icons, hero-metric theatre, and colour used as the only signal. Every money or delivery claim says where it comes from (Square verified, operator marked).

**Key Characteristics:**
- Flat, tonal layering. No decorative shadows.
- One accent (gold) for the primary action and "needs you"; blue for waiting on the customer, green for settled or booked, red for attention.
- Text always carries the meaning; colour and icons reinforce it.
- The brief wins over generic polish: monospace for figures and labels is a pinned choice.

## Colors

A graphite ground with a single warm accent and three semantic hues.

### Primary
- **Dispatch Gold** (#f5bf1f): the one primary action per booking, new requests, the active card outline, focus rings. Text on gold is Gold Ink (#14110a).

### Secondary
- **Signal Blue** (#74a9ff): waiting on someone else (quote sent, payment pending).
- **Booked Green** (#62d293): confirmed, Square verified, success notices.
- **Alert Red** (#ff8b82; text #ffd2ce): errors, needs payment review, past-date confirmed jobs.

### Neutral
- **Ground** (#0b0c0d), **Surface** (#121416), **Surface Raised** (#181b1e): page, panels, inset fields and active blocks.
- **Hairline** (#2a2f34) and **Hairline Strong** (#444c54): all borders. **Text** (#edeff1), **Muted** (#98a1a9), **Soft** (#c4c9ce), **Faint** (#8c959c, disabled only).

### Named Rules
**The One Gold Rule.** Gold marks the action the operator can take now. If two things are gold, one of them is wrong.
**The Evidence Rule.** Square-verified and operator-marked are always visibly different (green check chip versus gold pencil chip).

## Typography

**Sans:** IBM Plex Sans for text. **Mono:** IBM Plex Mono for figures, dates, IDs, status pills and small labels.

### Hierarchy
- **Display** (mono, 500, 1.7 to 2rem by viewport, tracking -0.012em): the four headline figures only.
- **Headline** (sans, 600, 1.4 to 1.65rem by viewport, 1.2): the open booking's customer name.
- **Title** (sans, 600, 1.125rem): panel headings.
- **Body** (sans, 400, 1rem, 1.55, measure 72ch): prose and field values. Root size is 93.75% (15px by default) so it follows the browser setting.
- **Label** (mono, 0.8rem floor, `--track-caps` 0.08em, or `--track-caps-wide` 0.12em for section labels): metadata, status pills, group counts. Nothing is set below 0.8rem.

Headings use `text-wrap: balance`; paragraphs and short notices `text-wrap: pretty`. Figures use tabular numerals. Buttons, tabs and pills trim to cap height where `text-box` is supported. Sans uses 400, 500, 600 and 700. Mono uses 400, 500 and 600.

## Layout

Two columns from 721px up: queue (250 to 360px) and booking. Below 721px one screen at a time with a back control; the action bar is pinned to the bottom. Spacing uses a 4px-based scale (`--space-1` to `--space-6`): tight inside a group, generous between groups. Facts sit on hairlines, not in nested boxes. Touch targets are 44px at 860px and below and on touch screens; desktop mouse controls are 36 to 40px (above the 24px minimum).

## Elevation & Depth

Flat with tonal layering: Ground, then Surface, then Surface Raised. No resting shadows. The only shadow vocabulary is feedback: a green 10px ring pulse after a verified save (`confirm-pulse`) and a 4px gold ring on the current journey step.

## Shapes

Square corners everywhere in the workspace (radius 0). One-pixel hairline borders define regions; a 2px gold underline marks the selected tab or filter. The sign-in card and workspace dock use rounded corners.

## Components

### Buttons
Primary: gold fill, Gold Ink text, one per booking. Secondary: hairline border, hover border gold. Ghost: transparent. Disabled: faint text, no fill. Focus: 2px gold ring, always visible. Saving, success and error states recolour the border (blue, green, red).

### Chips and status pills
Mono, 0.8rem, border plus icon plus text (never colour alone). Verified green, noted gold, waiting blue, alert red, idle muted.

### Job card
Name and status pill, service and waiting time, date and helpers, quote and balance, two route lines (clamped to two lines each), payment status. Active: gold border and tinted fill. Arrives with a capped six-card stagger.

### Queue group heading
Marker square plus label plus count, in dispatch order: Needs a quote, Awaiting deposit, Past date, Today, Upcoming, Completed, Closed.

### Today strip (signature component)
The day as a board: jobs placed on a Toronto-time axis by start and length, overlaps stacked in lanes, and a gold "Now" line on the Toronto clock while it is inside the 7 a.m. to 7 p.m. axis. Blocks narrower than 230px drop their status pill so names fit. A plain ordered list in time order on phones, without the Now line.

### Confirmation sheet
Native dialog. Cancel is focused first. Lists what the action will and will not do. Every write goes through it.

### Dock
The one rounded, frosted element in the workspace, set apart on purpose. One icon tile per workspace in dock order: Week, Dispatch, Operations, Pipeline, Finances, with a gold dot under the current one. Above 1099px it sits in the header (icon over a small label from 1100px); at 1099px and below it is a bar pinned to the bottom of the screen with labels, like a phone's home dock. On a phone held sideways (under 500px tall) it shrinks to icons only. Switching workspace slides the page in the dock's direction.

### Queue filter
A menu at the end of the Active, Closed, All row: New requests, Awaiting deposit, Deposit not paid, Jobs today, Conflicts. It shares one state with the headline tiles, so a tile and the menu always agree.

### Schedule conflict
A booking holds its start time plus its estimate (two hours if none). Red means a confirmed booking already holds the slot; gold means another request wants it. It shows on the job card, the Scheduled fact, the Schedule tab (live as the date or time is typed, with a button to open the other booking), the Today strip border and the confirm sheet.

### Activity timeline
Numbered from 1, oldest first: submitted, quote recorded, invoice created, invoice sent, deposit paid, confirmed, job complete, balance paid, then any closure. Only events the record proves are listed. A customer message sits inside the event that caused it. Square evidence shows "Last checked" rather than a payment time, and operator ticks are labelled Operator marked.

### Navigation
Tabs with arrow-key roving focus and a gold underline that slides in; number keys switch tabs. The header carries sync status, Jump, refresh and account.

### Jump palette
Ctrl or Cmd+K, or the header search button. A native dialog that finds a booking by name, ID or service, a tab, or an action (Refresh, Focus mode, Search). Arrow keys move, Enter opens, Esc closes. It only navigates; nothing in it writes a record.

### Workspaces
Five pages share one header, one dock and one set of tokens.
- **Operations**: the queue on the left, the booking on the right. Booking controls are shared with the Pipeline drawer. The queue opens on the selected page of up to 40 cards. Operators can expand in either direction. On phones the page scrolls as one list. Opening a card moves the name into the booking heading over 220ms on supporting browsers. Reduced motion skips the transition. Back returns focus to the selected card.
- **Pipeline**: four lanes (New request, Quote recorded, Confirmed, Done and closed). Lane titles are small caps labels, cards are the same job card summary, tinted by status. Draws 40 cards per lane, then "Show more". A card opens the full booking in a drawer.
- **Week** and **Dispatch**: the schedule by day and the route for one day. Travel time is a hatched block with a text label.
- **Finances**: three headline figures, with quote and pipeline figures in a disclosure, revenue by week, money by stage, owed by week. Sample history is hatched and labelled. The expandable table provides weekly values and identifies sample rows. Cancelled deposits are excluded from Collected. Booking dates never stand in for payment dates.

### Demo chip
One chip in the header identifies demo mode. Week and Dispatch also label illustrative travel or crew data in live mode. It opens a short list of what is sample data and what is not built yet. Label individual sample metrics where they appear.

### Page note
`PageNote` (and `LoadingNote`): the one-line message under a page header. Kinds: loading (status), error (alert), empty, info. Use it instead of a bare paragraph so every page announces the same way.

### Page boundary
`PageBoundary` wraps the lazily loaded pages. If one page throws, the header and dock stay and the operator sees "This page could not be shown" with a Reload button. It resets when they move to another page. BookingLoadState shows loading or retry in place of results when a workspace cannot use the booking list.

### Status tint
A status is colour, text and a faint tint of the same hue (`--gold-soft`, `--blue-soft`, `--green-soft`, `--red-soft`). Never tint alone.

## Known detector findings (reviewed, intentional)

- **Repeating-gradient stripes on Week and Day**: the hatched band is the travel-time block between two jobs. It carries meaning (drive time, not work time) and has a text label, so it is a data mark, not surface decoration.
- **"Small move" repeated in a Pipeline lane**: the demo data has three bookings with the same service name in one lane. Real data varies; the service name stays on every card because the card must stand alone when dragged into the drawer.
- **Fonts**: IBM Plex Sans (400/500/600/700) and Mono (400/500/600) are self-hosted in `public/fonts` (latin subset, `font-display: swap`). No third-party font requests.
- **Dock**: at 1099px and below the dock sits at the bottom of the screen (labels shown); above that it lives in the header.

## Do's and Don'ts

### Do:
- **Do** keep one gold primary action per booking and say what it will not do (nothing is sent to the customer).
- **Do** pair every colour with text or an icon.
- **Do** keep all colours in `src/tokens.css` and all spacing on the `--space-*` scale.
- **Do** keep motion to 100 to 220ms (one `--ease-out` curve), and make every animation respect reduced motion (fade only).
- **Do** use the target tokens (`--target-touch` 44px, `--target` 40px, `--target-compact` 32px) instead of raw heights, and `--space-tight` for the 6px step inside chips.
- **Do** keep motion off for reduced-motion users: workspace slides, tab fades and the saved tick are all disabled there.
- **Do** keep 44px targets on touch and 0.8rem as the smallest text.

### Don't:
- **Don't** add rounded corners, gradient text, glass or blur to the workspace. The dock is the single exception.
- **Don't** use gold for decoration, or red for anything that is not an error or a warning.
- **Don't** put prose in mono. Mono is for data: times, money, ids, counts. Captions and messages use the sans.
- **Don't** render an unbounded list. Lanes page at 40; anything new that can grow past a few hundred items needs the same.
- **Don't** nest boxes inside boxes; use hairlines and spacing.
- **Don't** put raw hex or rgba values in `styles.css`.
- **Don't** claim a payment is verified unless Square evidence matches the saved amounts.
