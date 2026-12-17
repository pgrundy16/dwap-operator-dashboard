import test from "node:test";
import assert from "node:assert/strict";
import { harness } from "./helpers/square-harness.js";

test("Script accepts all v0 action shapes and rejects forged attribution", () => {
  const { context } = harness();
  for (const body of [
    { action: "confirmBooking" }, { action: "completeJob", actualDurationHours: 1 },
    { action: "updateBooking", operatorNotes: "" },
    { action: "sendDeposit", quoteTotal: 0.3, depositAmount: 0.1, balanceDue: 0.2 },
    { action: "createBilling" }, { action: "linkBilling", invoiceId: "inv:a" },
    { action: "reconcileBilling" }, { action: "verifyDeposit", paymentId: "p" },
    { action: "communication", operation: "approve", kind: "CONFIRMATION", language: "fr", channel: "EMAIL", policyConfirmed: true },
    { action: "communication", operation: "resolve", messageId: "m", deliveryStatus: "FAILED" },
    ...["markLost", "cancelBooking", "correctTerminalReason"].map(action => ({ action, reasonCode: "OTHER", reasonNote: "Synthetic" })),
  ]) {
    const valid = { requestId: "REQ-1", ...body };
    context.validateDashboardPayload_(body.action, valid);
    assert.throws(() => context.validateDashboardPayload_(body.action, { ...valid, actor: "operator" }));
  }
});

test("characterize completion validation before the locked state check", () => {
  const { context } = harness();
  for (const hours of [0, undefined]) {
    context.validateDashboardPayload_("completeJob", { requestId: "REQ-1", actualDurationHours: hours });
  }
});
