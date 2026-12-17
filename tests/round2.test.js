import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("round 2 typography uses shared tracking tokens, not ad-hoc caps tracking", () => {
  const css = read("../src/styles.css");
  assert.doesNotMatch(css, /letter-spacing: 0\.(08|12)em/);
  assert.match(read("../src/tokens.css"), /--track-caps-wide/);
});

test("round 2 motion shares one easing token and honours reduced motion", () => {
  const css = read("../src/styles.css");
  assert.match(read("../src/tokens.css"), /--ease-out:/);
  assert.match(css, /\.job-card--active::before \{ animation: none; \}/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.queue-clear path/);
});

test("the jump palette only navigates and is wired to Ctrl/Cmd+K", () => {
  const palette = read("../src/components/CommandPalette.jsx");
  assert.doesNotMatch(palette, /fetch|api\./);
  assert.match(read("../src/App.jsx"), /useJumpShortcut\(isUnlocked/);
});

import { nowPosition, torontoMinutes } from "../src/lib/dayStrip.js";

test("the now line sits on the Toronto clock and disappears outside the axis", () => {
  assert.equal(torontoMinutes(new Date("2026-12-17T14:30:00Z")), 9 * 60 + 30); // EST is UTC-5 in December
  assert.equal(torontoMinutes(new Date("2026-07-17T14:30:00Z")), 10 * 60 + 30); // EDT is UTC-4 in July
  assert.equal(nowPosition(13 * 60, { start: 7 * 60, end: 19 * 60 }), 50);
  assert.equal(nowPosition(6 * 60, { start: 7 * 60, end: 19 * 60 }), null);
  assert.equal(nowPosition(600, { start: 0, end: 0 }), null);
});
