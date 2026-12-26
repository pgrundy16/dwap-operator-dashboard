---
name: DWAP Operator Dashboard
description: A dispatch board above a work desk, in a light and a dark look, for quoting, scheduling, confirming and closing service bookings.
colors:
  board: "#0f2a31"
  board-raised: "#1a3a42"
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
  gold-ink: "#1b1602"
  gold-text: "#6f4d00"
  green: "#17683f"
  blue: "#1d549f"
  red: "#a5261c"
typography:
  figures:
    fontFamily: "IBM Plex Sans Condensed, IBM Plex Sans, Arial Narrow, system-ui, sans-serif"
    fontSize: "2.5333rem"
    fontWeight: 500
  heading:
    fontFamily: "IBM Plex Sans Condensed, IBM Plex Sans, Arial Narrow, system-ui, sans-serif"
    fontSize: "1.2rem to 1.8667rem"
    fontWeight: 600
  body:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
  identifier:
    fontFamily: "IBM Plex Mono, ui-monospace, Menlo, Consolas, monospace"
    fontSize: "0.8rem"
rounded:
  pressable: "5px"
  dialogs: "12px"
  bottom-dock: "18px"
  page-regions: "0"
---

# Design System: DWAP Operator Dashboard

## Overview

**The board and the desk.** A dispatcher looks up at a board to see the day, then down at a desk to do the paperwork. Every page is built from those two surfaces.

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
- Fonts are self-hosted in `public/fonts` (latin subset, `font-display: swap`, OFL-1.1). There are no third-party font requests.

## Layout

- Regions are separated by a line or a change of surface, not by boxes inside boxes.
- From 721px the queue and the booking sit side by side. Below that it is one screen at a time with a back control.
- Spacing uses `--space-1` to `--space-6`. Touch targets are 44px at 860px and below and on touch screens.
- Page regions have square corners. Things you press have a 5px radius. Dialogs have 12px and the bottom dock 18px.
- Shadows appear only on things that float: dialogs, menus and the bottom dock.

## Components

### Header and dock
The dock has one tile per workspace: Week, Dispatch, Operations, Pipeline, Finances. Above 1099px it sits in the header. At 1099px and below it is a bar at the bottom of the screen. On a phone held sideways it shows icons only. Tiles do not grow on hover. Header figures read label over value and are hidden on phones.

### Buttons
Primary is gold. Secondary has a border. Quiet has neither. Focus is a 2px ring that is always visible.

### Queue row
A row, not a card: name and waiting age, date, service and helpers, route, payment, then any conflict. Rows are grouped in dispatch order: Needs a quote, Awaiting deposit, Past date, Today, Upcoming, Completed, Closed. The row also shows its own status pill and stage edge.

### Booking
Name, identifier and status on the left, the one next action on the right with a sentence on what it does and does not do. Below it: the four-step journey, the facts (Scheduled, Service, Route, Payment), then six tabs. Number keys switch tabs.

### Journey line
Four stretches filled to where the booking has got to, in its stage colour. It draws from the start when a booking opens or first scrolls into view. When a booking moves on, only the newly reached stretch draws, with one soft pulse. Reduced motion shows it already filled.

### Today strip
Jobs placed on a Toronto-time axis from 7 a.m. to 7 p.m. by start and length, overlaps stacked in lanes, with a gold Now line behind the blocks. On phones it is an ordered list.

### Queue filter
A menu at the end of the Active, Closed, All row: New requests, Awaiting deposit, Deposit not paid, Jobs today, Conflicts. It shares one state with the headline tiles, so a tile and the menu always agree.

### Schedule conflict
A booking holds its start time plus its estimate (two hours if none). Red means a confirmed booking already holds the slot; gold means another request wants it. It shows on the queue row, the Scheduled fact, the Schedule tab (live as the date or time is typed, with a link to open the other booking), the Today strip and the confirmation sheet.

### Activity timeline
Numbered from 1, oldest first: submitted, quote recorded, invoice created, invoice sent, deposit paid, confirmed, job complete, balance paid, then any closure. Only events the record proves are listed. A customer message sits inside the event that caused it. Square evidence shows "Last checked" rather than a payment time, and operator ticks are labelled Operator marked.

### Confirmation sheet
A native dialog with Cancel focused first. It lists what the action will and will not do. Every write goes through it.

### Jump palette
Ctrl or Cmd+K, or the header search button. A native dialog that finds a booking by name, ID or service, a tab, or an action (Refresh, Focus mode, Search). Arrow keys move, Enter opens, Esc closes. It only navigates; nothing in it writes a record.

### Workspaces
- **Operations**: the queue and the booking. The queue draws up to 40 rows at a time. Opening a row moves the name into the booking heading on supporting browsers.
- **Pipeline**: four lanes, 40 cards a lane, then "Show more". A card opens the full booking in a drawer that covers the header on phones.
- **Week** and **Dispatch**: the schedule by day and the route for one day. Travel time is a hatched block with a text label. Map pins carry the same job numbers as the list beside the map: a circle is a pickup, a square is a drop-off.
- **Finances**: headline figures and a collected and owed bar on the board; revenue by week, money by stage and owed by week on the desk. Sample history is hatched and labelled and shown in whole dollars. Booking dates never stand in for payment dates.

### Demo chip
One chip in the header identifies demo mode. Week and Dispatch also label illustrative travel or crew data in live mode. It opens a short list of what is sample data and what is not built yet. Label individual sample metrics where they appear.

### Page note
`PageNote` (and `LoadingNote`): the one-line message under a page header. Kinds: loading (status), error (alert), empty, info. Use it instead of a bare paragraph so every page announces the same way.

### Page boundary
`PageBoundary` wraps the lazily loaded pages. If one page throws, the header and dock stay and the operator sees "This page could not be shown" with a Reload button. It resets when they move to another page. BookingLoadState shows loading or retry in place of results when a workspace cannot use the booking list.

## Rules

- Keep all colours in `src/tokens.css`. No raw hex or rgba in `styles.css`.
- Keep motion between 100 and 220ms on the one `--ease-out` curve, except the journey line (420ms a stretch), and switch it off for reduced motion.
- Do not add all-caps labels, side stripes other than the stage edge, gradient text, glass, or boxes inside boxes.
- Do not use gold for decoration.
- Do not put sentences in mono.
- Do not draw an unbounded list.
- Do not claim a payment is verified unless Square evidence matches the saved amounts.
