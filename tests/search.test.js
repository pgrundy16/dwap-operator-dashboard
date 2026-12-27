import assert from "node:assert/strict";
import { test } from "node:test";
import { matchesSearch } from "../src/lib/search.js";

const job = { customerName: "Riley Sample", jobId: "DEMO-2026-005", serviceType: "Small move", phone: "(604) 555-0104", email: "riley@example.invalid", pickupAddress: "Example flat", dropoffAddress: null };

test("search finds a booking by phone, however the number is typed, and by email", () => {
  for (const query of ["", "riley", "555-0104", "6045550104", "604 555 0104", "RILEY@", "flat"]) assert.equal(matchesSearch(job, query), true, query);
  for (const query of ["zzz", "5550199", "dana"]) assert.equal(matchesSearch(job, query), false, query);
});

test("digits inside other text are not read as a phone number", () => {
  assert.equal(matchesSearch(job, "unit 5550104"), false);
});
