import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

test("pending terminal UI disables prohibited controls and keeps linked evidence reconcilable", async (t) => {
  const vite = await createServer({ server: { middlewareMode: true, ws: false } });
  t.after(() => vite.close());
  const { JobDetail } = await vite.ssrLoadModule("/src/components/JobDetail.jsx");
  // A control is unavailable when it is disabled or not rendered at all.
  const buttonDisabled = (html, label) => {
    const button = Array.from(html.matchAll(/<button\b([^>]*)>([^<]+)<\/button>/g))
      .find(([, , text]) => text === label);
    return button ? /\bdisabled=""/.test(button[1]) : true;
  };
  const quoteDraft = { preferredDate: "", preferredTime: "", estimatedTimeHours: "", actualDurationHours: "",
    operatorNotes: "", balanceCollected: false, quoteTotal: "500", depositAmount: "100", balanceDue: "400", depositLink: "" };
  for (const [target, status, reasonCode] of [
    ["LOST", "DEPOSIT_SENT", "PRICE"], ["CANCELLED", "CONFIRMED", "CUSTOMER_REQUEST"],
  ]) {
    const job = { requestId: "REQ-UI", status, quoteTotal: 500, depositAmount: 100,
      terminalState: { pending: { target, reasonCode, reasonNote: "Saved synthetic reason", startedAt: "2026-12-14T15:00:00Z" } } };
    for (const squareBilling of [undefined, { invoiceId: "inv:SYNTHETIC", publicUrl: "https://squareup.com/pay-invoice/synthetic" }]) {
      const html = renderToStaticMarkup(createElement(JobDetail, { job: { ...job, squareBilling }, quoteDraft }));
      assert.ok(html.includes(`${target} is pending`));
      assert.ok(html.includes("Invoice creation and association are paused"));
      assert.ok(html.includes("Saved synthetic reason"));
      for (const label of [
        "Create / resume Sandbox invoice", "Check and associate existing invoice", "Save booking edits",
        "Record Quote and Deposit", "Mark Confirmed", "Mark Done", "Check Square Sandbox deposit", "Approve manual handoff",
      ]) assert.equal(buttonDisabled(html, label), true, label);
      assert.equal(buttonDisabled(html, "Reconcile Square payments"), !squareBilling);
      assert.equal(buttonDisabled(html, `Retry ${target.toLowerCase()} transition`), false);
      assert.ok(!html.includes("Open Square Sandbox invoice payment page"));
    }
  }
  const { messageFor } = await vite.ssrLoadModule("/src/components/CommunicationPanel.jsx");
  for (const [kind, french, english] of [
    ["QUOTE_DEPOSIT", "Devis et dépôt", "Quote and deposit"],
    ["CONFIRMATION", "Confirmation de réservation", "Booking confirmation"],
    ["RESCHEDULE", "Modification de la réservation", "Reschedule"],
    ["COMPLETION_BALANCE", "Service terminé et solde", "Completion and balance"],
    ["CANCELLATION", "Annulation de la réservation", "Cancellation"],
    ["LOST_CLOSURE", "Clôture de la demande", "Lead closure"],
  ]) {
    const job = { requestId: "REQ-UI", preferredDate: "2026-12-14", preferredTime: "09:00" };
    assert.equal(messageFor(job, kind, "fr").subject, `Harbourline Moving & Delivery — ${french}`);
    assert.equal(messageFor(job, kind, "en").subject, `Harbourline Moving & Delivery — ${english}`);
  }
});

test("synthetic demo booking detail renders no enabled mutations or live provider links", async (t) => {
  const vite = await createServer({ server: { middlewareMode: true, ws: false } });
  t.after(() => vite.close());
  const { JobDetail } = await vite.ssrLoadModule("/src/components/JobDetail.jsx");
  const { demoJobs } = await vite.ssrLoadModule("/src/lib/demoJobs.js");
  const quoteDraft = { preferredDate: "", preferredTime: "", estimatedTimeHours: "", actualDurationHours: "",
    operatorNotes: "", balanceCollected: false, quoteTotal: "", depositAmount: "", balanceDue: "", depositLink: "" };
  for (const job of demoJobs) {
    assert.match(job.requestId, /^demo-request-/);
    assert.match(job.email, /@example\.invalid$/);
    const html = renderToStaticMarkup(createElement(JobDetail, { job, quoteDraft, isReadOnly: true }));
    assert.ok(html.includes(job.customerName));
    assert.ok(!html.includes("/pay-invoice/"));
    const buttons = [...html.matchAll(/<button\b([^>]*)>/g)];
    assert.ok(buttons.length > 0);
    // Section tabs and the buttons that open a tab or another booking only change what is shown; every other button must stay disabled.
    for (const [, attributes] of buttons) {
      if (/\brole="tab"/.test(attributes) || /\bdata-nav="(tab|job)"/.test(attributes)) continue;
      assert.match(attributes, /\bdisabled=""/);
    }
  }
});
