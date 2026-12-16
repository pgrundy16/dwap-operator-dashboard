// Synthetic bookings covering each lifecycle state for dashboard parity checks.
const base = {
  jobId: "UI-1", requestId: "ui-request-1", serviceType: "Small move", customerName: "Alex Example",
  phone: "555-0100", email: "alex@example.invalid", preferredDate: "2030-03-04", preferredTime: "09:00",
  estimatedTimeHours: 3, actualDurationHours: null, helpersNeeded: 2, pickupAddress: "1 Example Street",
  dropoffAddress: "2 Sample Avenue", stairsInvolved: true, elevatorAtPickup: false, elevatorAtDropoff: true,
  submittedAt: "2030-02-01T14:00:00Z", additionalNotes: "Synthetic customer note.", operatorNotes: "",
  serviceDetails: { load: "Studio" }, riskFlags: ["Heavy item"], quoteTotal: null, depositAmount: null,
  balanceDue: null, depositLink: "", depositPaid: false, balanceCollected: false,
  communications: { history: [] }, terminalState: {},
};
const money = { quoteTotal: 500, depositAmount: 100, balanceDue: 400, depositSentAt: "2030-02-02T15:00:00Z" };
const billing = {
  requestId: "ui-request-1", status: "UNPAID", invoiceId: "inv:SYNTHETIC", orderId: "order-synthetic",
  customerId: "customer-synthetic", publicUrl: "https://squareup.com/pay-invoice/synthetic",
  intent: { quoteCents: 50000, depositCents: 10000, depositDueDate: "2030-02-10", balanceDueDate: "2030-03-04", locationTimezone: "America/Toronto" },
  depositOutcome: "UNPAID", balanceOutcome: "UNPAID", cardPaidCents: 0, outstandingCents: 50000, refundedCents: 0,
  checkedAt: "2030-02-03T15:00:00Z", payments: [{ paymentId: "pay-synthetic", status: "PENDING", amountCents: 10000, refundedCents: 0 }],
};
const event = { at: "2030-02-05T15:00:00Z", reasonCode: "PRICE", reasonNote: "Synthetic reason", correction: false };

export const fixtures = {
  fresh: { ...base, status: "NEW" },
  quoted: { ...base, ...money, status: "DEPOSIT_SENT", squareBilling: billing },
  confirmed: { ...base, ...money, status: "CONFIRMED", depositPaid: true, confirmedAt: "2030-02-04T15:00:00Z",
    communications: { history: [{ id: "m1", kind: "CONFIRMATION", channel: "EMAIL", language: "en", status: "PENDING_EXTERNAL", approvedAt: "2030-02-04T16:00:00Z" }] } },
  done: { ...base, ...money, status: "DONE", depositPaid: true, actualDurationHours: 3.5,
    confirmedAt: "2030-02-04T15:00:00Z", completedAt: "2030-03-04T18:00:00Z" },
  lost: { ...base, ...money, status: "LOST", terminalState: {
    history: [{ ...event, target: "LOST", source: "DEPOSIT_SENT" }],
    financialReview: { invoiceReviewRequired: true, refundReviewRequired: false, balanceReviewRequired: false, cardFundsCentsAtTransition: 0, evidenceCheckedAt: "" } } },
  pending: { ...base, ...money, status: "CONFIRMED", terminalState: {
    pending: { target: "CANCELLED", reasonCode: "WEATHER", reasonNote: "Synthetic pending reason", startedAt: "2030-02-05T15:00:00Z" } } },
};

export function draftFor(job) {
  return { quoteTotal: job.quoteTotal ?? "", depositAmount: job.depositAmount ?? "", balanceDue: job.balanceDue ?? "",
    depositLink: job.depositLink, preferredDate: job.preferredDate, preferredTime: job.preferredTime,
    estimatedTimeHours: job.estimatedTimeHours ?? "", operatorNotes: job.operatorNotes,
    actualDurationHours: job.actualDurationHours ?? "", balanceCollected: job.balanceCollected };
}

const decode = (text) => text.replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
const plain = (html) => decode(html.replace(/<!-- -->/g, "").replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, "\n"))
  .split("\n").map((line) => line.trim()).filter(Boolean);

// What the operator can read and operate: text, buttons with their disabled state, and form controls.
export function describeMarkup(html) {
  const controls = [...html.matchAll(/<(input|select|textarea)\b([^>]*)>/g)].map(([, tag, attributes]) =>
    [tag, attributes.match(/type="([^"]+)"/)?.[1] || "", /\bdisabled=""/.test(attributes) ? "off" : "on"].join(":")).sort();
  const buttons = [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(([, attributes, body]) =>
    [plain(body).join(" "), /\bdisabled=""/.test(attributes) ? "off" : "on"]);
  return { text: [...new Set(plain(html))], buttons, controls };
}
