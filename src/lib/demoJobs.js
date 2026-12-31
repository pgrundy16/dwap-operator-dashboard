// @ts-check
// Synthetic portfolio records. Used only with ?demo=1.
const baseDemoJobs = [{
  jobId: "DEMO-2026-001", requestId: "demo-request-001", status: "NEW",
  serviceType: "Small move", customerName: "Alex Example", phone: "555-0100",
  email: "alex@example.invalid", preferredDate: "2026-11-12", preferredTime: "09:00",
  estimatedTimeHours: 2, helpersNeeded: 1, pickupAddress: "Example pickup, Sample City",
  dropoffAddress: "Example dropoff, Sample City", stairsInvolved: false,
  elevatorAtPickup: true, elevatorAtDropoff: false, submittedAt: "2026-11-01T14:00:00Z",
  additionalNotes: "Synthetic demonstration record.", serviceDetails: { load: "Studio apartment" },
  quoteTotal: null, depositAmount: null, balanceDue: null, depositLink: "", depositPaid: false,
  actualDurationHours: null, operatorNotes: "", riskFlags: [],
}, {
  jobId: "DEMO-2026-002", requestId: "demo-request-002", status: "LOST",
  serviceType: "Small move", customerName: "Jordan Example", phone: "555-0101",
  email: "jordan@example.invalid", preferredDate: "2026-11-13", preferredTime: "10:00",
  estimatedTimeHours: 2, helpersNeeded: 1, pickupAddress: "Example origin, Sample City",
  dropoffAddress: "Example destination, Sample City", submittedAt: "2026-11-02T14:00:00Z",
  quoteTotal: 500, depositAmount: 100, balanceDue: 400, depositLink: "", depositPaid: false,
  actualDurationHours: null, operatorNotes: "", riskFlags: [],
  terminalState: { history: [{ target: "LOST", source: "DEPOSIT_SENT", reasonCode: "PRICE", reasonNote: "Sample quote declined", at: "2026-11-04T15:00:00Z", actor: "authenticated_dashboard_session", correction: false }], financialReview: { invoiceReviewRequired: false, refundReviewRequired: false, balanceReviewRequired: false, cardFundsCentsAtTransition: 0, evidenceCheckedAt: "" } },
}, {
  jobId: "DEMO-2026-003", requestId: "demo-request-003", status: "CANCELLED",
  serviceType: "Small move", customerName: "Taylor Example", phone: "555-0102",
  email: "taylor@example.invalid", preferredDate: "2026-11-14", preferredTime: "11:00",
  estimatedTimeHours: 3, helpersNeeded: 2, pickupAddress: "Example pickup, Sample City",
  dropoffAddress: "Example dropoff, Sample City", submittedAt: "2026-11-03T14:00:00Z",
  quoteTotal: 700, depositAmount: 200, balanceDue: 500, depositLink: "", depositPaid: true,
  actualDurationHours: null, operatorNotes: "", riskFlags: [],
  terminalState: { history: [{ target: "CANCELLED", source: "CONFIRMED", reasonCode: "CUSTOMER_REQUEST", reasonNote: "Sample booking cancelled", at: "2026-11-06T15:00:00Z", actor: "authenticated_dashboard_session", correction: false }], financialReview: { invoiceReviewRequired: true, refundReviewRequired: true, balanceReviewRequired: true, cardFundsCentsAtTransition: 20000, evidenceCheckedAt: "2026-11-06T14:00:00Z" } },
}];

// Dates for the richer records are relative to today (Toronto) so the "today" tiles always have something to show.
/** @param {number} offsetDays */
const torontoDay = (offsetDays) => {
  const date = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
};
/** @param {number} offsetDays */
const at = (offsetDays, time = "14:00") => `${torontoDay(offsetDays)}T${time}:00Z`;
const common = {
  stairsInvolved: false, elevatorAtPickup: true, elevatorAtDropoff: true, additionalNotes: "Synthetic demonstration record.",
  operatorNotes: "", serviceDetails: {}, riskFlags: [], depositLink: "", depositPaid: false, balanceCollected: false,
  actualDurationHours: null, communications: { history: [] }, terminalState: {},
};
/** @param {string} id @param {number} quote @param {number} deposit @param {Record<string, unknown>} extra */
const billing = (id, quote, deposit, extra) => ({
  schemaVersion: 1, environment: "sandbox", requestId: `demo-request-${id}`, status: "UNPAID", invoiceId: `inv:DEMO-${id}`, orderId: `order-demo-${id}`, customerId: `customer-demo-${id}`,
  intent: { quoteCents: quote * 100, depositCents: deposit * 100, depositDueDate: torontoDay(-1), balanceDueDate: torontoDay(2), locationTimezone: "America/Toronto" },
  depositOutcome: "UNPAID", balanceOutcome: "UNPAID", cardPaidCents: 0, outstandingCents: quote * 100, refundedCents: 0,
  checkedAt: at(0, "13:00"), payments: [], ...extra,
});

// One record in each lifecycle state, so every status, payment chip and queue order can be seen.
const richDemoJobs = [{
  ...common, jobId: "DEMO-2026-004", requestId: "demo-request-004", status: "NEW", serviceType: "Junk removal",
  customerName: "Morgan Sample", phone: "555-0103", email: "morgan@example.invalid", preferredDate: torontoDay(1), preferredTime: "09:30",
  estimatedTimeHours: 3, helpersNeeded: 2, pickupAddress: "Sample garage, Example City", dropoffAddress: "",
  stairsInvolved: true, submittedAt: at(-1), serviceDetails: { load: "Garage clear-out", disposal: "Mixed" },
  additionalNotes: "Synthetic request: two-car garage, old shelving and boxes.", riskFlags: ["Heavy item"],
  quoteTotal: null, depositAmount: null, balanceDue: null,
}, {
  ...common, jobId: "DEMO-2026-005", requestId: "demo-request-005", status: "DEPOSIT_SENT", serviceType: "Two-bedroom move",
  customerName: "Riley Sample", phone: "555-0104", email: "riley@example.invalid", preferredDate: torontoDay(5), preferredTime: "09:00",
  estimatedTimeHours: 6, helpersNeeded: 3, pickupAddress: "Example flat, Sample City", dropoffAddress: "Sample house, Example City",
  submittedAt: at(-3), depositSentAt: at(-2), quoteTotal: 900, depositAmount: 250, balanceDue: 650,
  squareBilling: billing("005", 900, 250, { createdAt: at(-1, "11:00"), depositOutcome: "PENDING", payments: [{ paymentId: "pay-demo-005", status: "PENDING", amountCents: 25000, refundedCents: 0 }] }),
}, {
  ...common, jobId: "DEMO-2026-006", requestId: "demo-request-006", status: "CONFIRMED", serviceType: "Small move",
  customerName: "Casey Sample", phone: "555-0105", email: "casey@example.invalid", preferredDate: torontoDay(0), preferredTime: "13:00",
  estimatedTimeHours: 3, helpersNeeded: 2, pickupAddress: "Sample studio, Example City", dropoffAddress: "Example condo, Sample City",
  submittedAt: at(-6), depositSentAt: at(-5), confirmedAt: at(-4), quoteTotal: 650, depositAmount: 200, balanceDue: 450, depositPaid: true,
  communications: { history: [
    { id: "msg-demo-006a", kind: "QUOTE_DEPOSIT", channel: "EMAIL", language: "en", status: "SENT", approvedAt: at(-5, "15:10"), resolvedAt: at(-5, "15:12") },
    { id: "msg-demo-006b", kind: "CONFIRMATION", channel: "EMAIL", language: "en", status: "PENDING_EXTERNAL", approvedAt: at(-4, "16:00") },
  ] },
  squareBilling: billing("006", 650, 200, { createdAt: at(-5, "15:00"), status: "PARTIALLY_PAID", depositOutcome: "VERIFIED", cardPaidCents: 20000, outstandingCents: 45000,
    payments: [{ paymentId: "pay-demo-006", status: "COMPLETED", amountCents: 20000, refundedCents: 0 }] }),
}, {
  ...common, jobId: "DEMO-2026-009", requestId: "demo-request-009", status: "CONFIRMED", serviceType: "Furniture delivery",
  customerName: "Dana Sample", phone: "555-0108", email: "dana@example.invalid", preferredDate: torontoDay(0), preferredTime: "09:00",
  estimatedTimeHours: 2, helpersNeeded: 2, pickupAddress: "Sample showroom, Example City", dropoffAddress: "Example townhouse, Sample City",
  submittedAt: at(-5), depositSentAt: at(-4), confirmedAt: at(-3), quoteTotal: 480, depositAmount: 120, balanceDue: 360, depositPaid: true,
}, {
  ...common, jobId: "DEMO-2026-007", requestId: "demo-request-007", status: "CONFIRMED", serviceType: "Delivery",
  customerName: "Jamie Sample", phone: "555-0106", email: "jamie@example.invalid", preferredDate: torontoDay(1), preferredTime: "10:30",
  estimatedTimeHours: 2, helpersNeeded: 1, pickupAddress: "Sample store, Example City", dropoffAddress: "Example home, Sample City",
  submittedAt: at(-4), depositSentAt: at(-3), confirmedAt: at(-2), quoteTotal: 320, depositAmount: 80, balanceDue: 240, depositPaid: true,
}, {
  ...common, jobId: "DEMO-2026-008", requestId: "demo-request-008", status: "DONE", serviceType: "Small move",
  customerName: "Avery Sample", phone: "555-0107", email: "avery@example.invalid", preferredDate: torontoDay(-2), preferredTime: "09:00",
  estimatedTimeHours: 3, actualDurationHours: 3.5, helpersNeeded: 2, pickupAddress: "Example pickup, Sample City", dropoffAddress: "Example dropoff, Sample City",
  submittedAt: at(-9), depositSentAt: at(-8), confirmedAt: at(-7), completedAt: at(-2, "18:00"), quoteTotal: 540, depositAmount: 150, balanceDue: 390,
  depositPaid: true, balanceCollected: true,
  communications: { history: [
    { id: "msg-demo-008a", kind: "QUOTE_DEPOSIT", channel: "EMAIL", language: "en", status: "SENT", approvedAt: at(-8, "15:10"), resolvedAt: at(-8, "15:12") },
    { id: "msg-demo-008b", kind: "CONFIRMATION", channel: "EMAIL", language: "en", status: "SENT", approvedAt: at(-7, "16:00"), resolvedAt: at(-7, "16:02") },
    { id: "msg-demo-008c", kind: "COMPLETION_BALANCE", channel: "QUO", language: "en", status: "SENT", approvedAt: at(-2, "18:10"), resolvedAt: at(-2, "18:12") },
  ] },
  squareBilling: billing("008", 540, 150, { createdAt: at(-8, "15:00"), status: "PAID", depositOutcome: "VERIFIED", balanceOutcome: "VERIFIED", cardPaidCents: 54000, outstandingCents: 0, checkedAt: at(-1, "15:00"),
    payments: [{ paymentId: "pay-demo-008a", status: "COMPLETED", amountCents: 15000, refundedCents: 0 }, { paymentId: "pay-demo-008b", status: "COMPLETED", amountCents: 39000, refundedCents: 0 }] }),
}];

// Finished, paid work from the month before this one, which is the period Finances opens on.
const lastMonthDay = (/** @type {number} */ day) => {
  const [year = 0, month = 1] = torontoDay(0).split("-").map(Number);
  return new Date(Date.UTC(year, month - 2, day)).toISOString().slice(0, 10);
};
const pastDone = /** @type {[string, string, string, number, number, number][]} */ ([
  ["010", "Robin Sample", "Two-bedroom move", 5, 860, 220],
  ["011", "Sam Sample", "Junk removal", 13, 310, 80],
  ["012", "Quinn Sample", "Furniture delivery", 21, 420, 100],
]).map(([id, customerName, serviceType, day, quoteTotal, depositAmount]) => {
  const date = lastMonthDay(day);
  return {
    ...common, jobId: `DEMO-2026-${id}`, requestId: `demo-request-${id}`, status: "DONE", serviceType, customerName, phone: `555-0${id}`,
    email: `${customerName.split(" ")[0]?.toLowerCase()}@example.invalid`, preferredDate: date, preferredTime: "10:00", estimatedTimeHours: 3,
    actualDurationHours: 3, helpersNeeded: 2, pickupAddress: "Example pickup, Sample City", dropoffAddress: "Example dropoff, Sample City",
    submittedAt: `${lastMonthDay(day - 6)}T14:00:00Z`, depositSentAt: `${lastMonthDay(day - 5)}T14:00:00Z`, confirmedAt: `${lastMonthDay(day - 4)}T14:00:00Z`,
    completedAt: `${date}T18:00:00Z`, quoteTotal, depositAmount, balanceDue: quoteTotal - depositAmount, depositPaid: true, balanceCollected: true,
  };
});

// The three original records get relative dates too, so no record ever looks months overdue.
/** @type {[number, number, string][]} */
const rebase = [[4, -1, "2026-11-12"], [6, -4, "2026-11-13"], [-3, -7, "2026-11-14"]];
baseDemoJobs.forEach((job, index) => {
  const [due, submitted] = rebase[index] ?? [0, 0];
  job.preferredDate = torontoDay(due);
  job.submittedAt = at(submitted);
});

export const demoJobs = [...baseDemoJobs, ...richDemoJobs, ...pastDone];
