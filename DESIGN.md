---
name: DWAP Operator Dashboard
description: A light "route sheet" for quoting, scheduling, confirming and closing service bookings, framed by a petrol shell.
colors:
  ground: "#e9eeed"
  surface: "#ffffff"
  surface-inset: "#f3f6f6"
  line: "#dbe2e1"
  line-strong: "#b9c5c4"
  field-border: "#748685"
  text: "#112529"
  text-muted: "#4b6064"
  text-soft: "#2f464a"
  text-faint: "#647679"
  gold: "#f5bf1f"
  gold-hover: "#e8b00d"
  gold-ink: "#14110a"
  gold-text: "#805400"
  green: "#0c6b41"
  blue: "#1d55b8"
  red: "#b3261e"
  red-text: "#8c1d18"
  shell: "#10303a"
  shell-raised: "#183f4b"
  shell-text: "#f2f8f7"
  shell-muted: "#a9c3c5"
typography:
  headline:
    fontFamily: "Barlow Semi Condensed, Barlow, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 700
    lineHeight: 1.1
  body:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
  label:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
  identifier:
    fontFamily: "IBM Plex Mono, ui-monospace, Menlo, Consolas, monospace"
    fontSize: "0.8125rem"
rounded:
  control: "6px"
  surface: "10px"
  pill: "999px"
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
    rounded: "{rounded.control}"
    height: "40px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    height: "40px"
  job-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.surface}"
---

# Design System: DWAP Operator Dashboard

## Overview

**Creative North Star: "The Route Sheet"**

The paper a dispatcher actually works from, on screen: white sheets on a pale grey-green desk, big condensed figures for times and money, and every job drawn as a route from a pickup to a dropoff. A deep petrol shell (header, phone tab bar, sign-in brand panel) frames the work and keeps navigation out of the content's way. It is a light theme, chosen for a person who reads it at a desk and outdoors on a phone.

Rejected on purpose: dark glass, frosted docks, monospace for everything, gradient text, decorative icons, hero-metric theatre and colour as the only signal. Every money or delivery claim says where it comes from (Square verified, operator marked).

**Key Characteristics:**
- White surfaces with one soft lift on a tinted ground.
- One accent (gold) for the primary action and "needs you"; blue for waiting on the customer, green for settled or booked, red for attention.
- Text always carries the meaning; colour and shape reinforce it.
- The queue and the open booking sit side by side, and on desktop each scrolls in its own full-height pane.

## Colors

### Primary
- **Dispatch Gold** (#f5bf1f): the one primary action per booking, new requests, the current workspace marker. Text on gold is Gold Ink (#14110a). Gold never carries text on a light surface; use Gold Text (#805400) there.

### Shell
- **Petrol** (#10303a) and **Petrol Raised** (#183f4b): header, bottom tab bar, sign-in panel, and dark markers such as the Now pill. Its own text, line and status tokens (`--shell-*`) keep contrast on it.

### Secondary
- **Signal Blue** (#1d55b8): waiting on someone else, and the focus ring.
- **Booked Green** (#0c6b41): confirmed, Square verified, success notices.
- **Alert Red** (#b3261e; text #8c1d18): errors, payment review, past-date confirmed jobs, conflicts.

### Neutral
- **Ground** (#e9eeed), **Surface** (#ffffff), **Inset** (#f3f6f6), **Line** (#dbe2e1), **Line Strong** (#b9c5c4), **Text** (#112529), **Muted** (#4b6064).

### Named Rules
**The One Gold Rule.** Gold marks the action the operator can take now. If two things are gold, one of them is wrong.
**The Evidence Rule.** Square-verified and operator-marked are always visibly different (green check chip versus gold pencil chip).

## Typography

**Barlow** (drawn from highway and vehicle lettering) for text and labels. **Barlow Semi Condensed** (`--figures`) for headings, times, money and counts, with tabular figures. **IBM Plex Mono** (`--mono`) for identifiers only. All are self-hosted latin subsets with `font-display: swap`; no third-party font requests.

Root size follows the browser setting (100%). Body is 1rem; `--text-xs` (0.8125rem) is the floor for metadata. Labels are sentence case. Tracking is slight (`--track-caps` 0.02em, `--track-caps-wide` 0.04em).

## Layout

- **1100px and up**: header holds brand, workspace navigation, status and tools on one row. Operations shows a summary band (four figures beside the Today strip), then queue (280 to 360px) and booking. At 720px of height and more, both are full-height panes with their own scroll.
- **721 to 1099px**: queue beside booking, tabs in a three-column grid, the week as an agenda, navigation in a bottom tab bar. The queue filter menu takes its own row.
- **720px and below**: one screen at a time with a back control; the action bar is pinned above the tab bar.

Spacing uses the `--space-*` scale. Touch targets are 44px at 860px and below and on touch screens.

## Elevation & Depth

Ground, then white Surface with `--lift` (a small two-layer shadow). Inset fill marks facts and grouped controls. Larger shadows belong only to things that float: menus, tooltips, drawers and dialogs.

## Shapes

Controls 6px (`--radius-control`), surfaces 10px (`--radius`), status pills and chips fully round. Pickup is a hollow circle, dropoff a solid square.

## Components

### Route (signature)
Every job is drawn as pickup, road line, dropoff: in the queue card, under the booking facts, and on sign-in. The road draws itself once when a booking opens; reduced motion shows it static. Screen readers get the plain "pickup → dropoff" sentence.

### Buttons
Primary: gold fill, Gold Ink text, one per booking. Secondary: white with a line border. Focus: 2px blue ring (`--focus`), always visible. Saving, success and error states recolour the border.

### Status pills
Word, dot and tint, one anatomy everywhere. Never tint alone.

### Job card
Name and status pill, service and waiting time, date and helpers, the route, payment status and any conflict flag. Active: petrol outline.

### Workspace navigation
Plain words with icons in the petrol header, gold underline on the current one (icons hide from 1100 to 1399px). At 1099px and below, a full-width petrol tab bar at the bottom. No hover growth.

### Queue filter, schedule conflict, activity timeline
- The filter at the end of Active, Closed, All shares one state with the headline tiles.
- A booking holds its start time plus its estimate (two hours if none). Red means a confirmed booking holds the slot; gold means another request wants it.
- The timeline is numbered from 1, oldest first, and lists only events the record proves.

### Today strip
Jobs on a Toronto-time axis by start and length, overlaps stacked, with a "Now" marker inside 7 a.m. to 7 p.m. A time-ordered list on phones.

### Confirmation sheet
Native dialog. Cancel is focused first. Lists what the action will and will not do. Every write goes through it.

### Jump palette
Ctrl or Cmd+K, or the header search button. A native dialog that finds a booking by name, ID or service, a tab, or an action (Refresh, Focus mode, Search). Arrow keys move, Enter opens, Esc closes. It only navigates; nothing in it writes a record.

### Workspaces
Five pages share one header, one navigation and one set of tokens.
- **Operations**: the queue on the left, the booking on the right. Booking controls are shared with the Pipeline drawer. The queue opens on the selected page of up to 40 cards. Operators can expand in either direction. On phones the page scrolls as one list. Opening a card moves the name into the booking heading over 220ms on supporting browsers. Reduced motion skips the transition. Back returns focus to the selected card.
- **Pipeline**: four lanes (New request, Quote recorded, Confirmed, Done and closed). Lane titles are sentence-case labels, cards are the same job card summary, tinted by status. Draws 40 cards per lane, then "Show more". A card opens the full booking in a drawer.
- **Week** and **Dispatch**: the schedule by day and the route for one day. Travel time is a hatched block with a text label.
- **Finances**: three headline figures, with quote and pipeline figures in a disclosure, revenue by week, money by stage, owed by week. Sample history is hatched and labelled. The expandable table provides weekly values and identifies sample rows. Cancelled deposits are excluded from Collected. Booking dates never stand in for payment dates.

### Demo chip
One chip in the header identifies demo mode. Week and Dispatch also label illustrative travel or crew data in live mode. It opens a short list of what is sample data and what is not built yet. Label individual sample metrics where they appear.

### Page note
`PageNote` (and `LoadingNote`): the one-line message under a page header. Kinds: loading (status), error (alert), empty, info. Use it instead of a bare paragraph so every page announces the same way.

### Page boundary
`PageBoundary` wraps the lazily loaded pages. If one page throws, the header and navigation stay and the operator sees "This page could not be shown" with a Reload button. It resets when they move to another page. BookingLoadState shows loading or retry in place of results when a workspace cannot use the booking list.

## Known detector findings (reviewed, intentional)

- **Repeating-gradient stripes on Week and Day**: the travel-time block between two jobs. It carries meaning and has a text label.
- **"Small move" repeated in a Pipeline lane**: demo data; the card must stand alone in the drawer.
- **Inset bar on the selected day** (`.daypick__day[aria-pressed="true"]`): a selected-state underline, not a side stripe.
- **A few off-scale radii and sizes** (1 to 5px on small marks and segments, 1.75rem page and booking headings).

## Implementation note

`src/theme.css` is a layer over `styles.css` and `pages.css`. If this design is chosen, fold it into those files and remove the overridden rules.

## Do's and Don'ts

### Do:
- **Do** keep one gold primary action per booking and say what it will not do (nothing is sent to the customer).
- **Do** pair every colour with text or an icon.
- **Do** keep all colours in `src/tokens.css` and spacing on the `--space-*` scale.
- **Do** keep motion short and give every animation a reduced-motion fallback.
- **Do** keep 44px targets on touch.

### Don't:
- **Don't** add gradient text, glass or blur.
- **Don't** use gold for decoration or as text on light surfaces, or red for anything that is not an error or warning.
- **Don't** set prose, labels or figures in mono; identifiers only.
- **Don't** render an unbounded list. Lanes page at 40.
- **Don't** put raw hex or rgba values in `styles.css`.
- **Don't** claim a payment is verified unless Square evidence matches the saved amounts.
