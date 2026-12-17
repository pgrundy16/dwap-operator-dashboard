declare const identity: unique symbol;
type Id<K extends string> = string & { readonly [identity]: K };
export type RequestId = Id<"request">;
export type JobId = Id<"display">;
export type OperationId = Id<"operation">;
export type CorrelationId = Id<"correlation">;
export type Status = "NEW" | "DEPOSIT_SENT" | "CONFIRMED" | "DONE" | "LOST" | "CANCELLED";
export type Schedule = { preferredDate: string; preferredTime: string; estimatedTimeHours: number };
export type EventRef = { readonly requestId: RequestId; calendarId: string } & (
  | { role: "lead"; eventId: Id<"leadEvent"> }
  | { role: "jobs"; eventId: Id<"jobsEvent"> }
);
type Terms = { quoteTotal: number; depositAmount: number; balanceDue: number };
type Nullable<T> = { [K in keyof T]: T[K] | null };
export type Booking = Readonly<{ requestId: RequestId }> & Omit<Schedule, "estimatedTimeHours"> & {
  estimatedTimeHours: number | null;
  customerName: string; email: string; phone: string; serviceType: string;
  pickupAddress: string; dropoffAddress: string; submittedAt: string;
  additionalNotes: string; serviceDetails: Record<string, unknown>;
};
export type Outcome = "NOT_REQUIRED" | "PENDING" | "PARTIAL" | "UNPAID" | "VERIFIED" | "REFUND_REVIEW" | "RECONCILIATION_REQUIRED" | "AMOUNT_MISMATCH" | "FAILED" | "CANCELED";
export type Payment = {
  paymentId: Id<"payment">; amountCents: number; refundedCents: number;
  status: string;
};
export type Billing = {
  readonly requestId: RequestId;
  intent: Readonly<{ quoteCents: number; depositCents: number }>;
  invoiceId?: Id<"invoice">; orderId?: Id<"order">; customerId?: Id<"customer">;
  depositOutcome?: Outcome; balanceOutcome?: Outcome; payments?: Payment[]; checkedAt?: string;
};
export type Approval = {
  kind: "QUOTE_DEPOSIT" | "CONFIRMATION" | "RESCHEDULE" | "COMPLETION_BALANCE" | "LOST_CLOSURE" | "CANCELLATION";
  channel: "EMAIL" | "QUO"; language: "en" | "fr";
};
export type Message = Approval & {
  id: Id<"message">; approvedAt: string; fingerprint: string;
} & ({ status: "PENDING_EXTERNAL" } | { status: "SENT" | "FAILED"; resolvedAt: string });
export type Job = Booking & Nullable<Terms> & {
  jobId: JobId; status: Status; actualDurationHours: number | null;
  depositPaid: boolean; balanceCollected: boolean;
  completedAt?: string; depositSentAt?: string;
  squareBilling?: Billing; squareDepositEvidence?: Payment & { outcome: Outcome; expectedDepositCents: number };
  communications?: { history: Message[] };
};
type Target = { readonly requestId: RequestId };
type Display = { jobId?: JobId };
type Patch = Schedule & Pick<Job, "quoteTotal" | "depositAmount" | "actualDurationHours" | "balanceCollected"> & { operatorNotes: string };
type Changes = { [K in keyof Patch]: Pick<Patch, K> & Partial<Patch> }[keyof Patch];
type Lost = "PRICE" | "NO_RESPONSE" | "SCHEDULE" | "SERVICE_FIT" | "OTHER";
type Cancel = "CUSTOMER_REQUEST" | "WEATHER" | "STAFFING" | "DUPLICATE" | "OTHER";
export type Command = Target & (
  | (Display & { action: "updateBooking" } & Changes)
  | (Display & { action: "sendDeposit"; depositLink?: string } & Terms)
  | (Display & { action: "confirmBooking" })
  | (Display & { action: "completeJob"; actualDurationHours: number })
  | { action: "verifyDeposit"; paymentId: Id<"payment"> }
  | { action: "createBilling" | "reconcileBilling" }
  | { action: "linkBilling"; invoiceId: Id<"invoice"> }
  | ({ action: "communication"; operation: "approve"; policyConfirmed: true } & Approval)
  | { action: "communication"; operation: "resolve"; messageId: Id<"message">; deliveryStatus: "SENT" | "FAILED" }
  | { action: "markLost"; reasonCode: Lost; reasonNote: string }
  | { action: "cancelBooking"; reasonCode: Cancel; reasonNote: string }
  | { action: "correctTerminalReason"; reasonCode: Lost | Cancel; reasonNote: string }
);
export type Session = { authenticated: false; expiresAt: null } | { authenticated: true; expiresAt: number };
export type Principal = { kind: "shared"; expiresAt: number } | { kind: "squareWebhook"; action: "reconcileBilling" };
export type Reply<T> = ({ ok: true } & T) | { ok: false; error: string };
export type JobsReply = Reply<{ jobs: Job[]; identityIssueCount?: number }>;
export type MutationReply = Reply<{ job: Job }>;
export type Webhook = { action: "squareWebhook"; eventId: Id<"squareEvent">; resourceType: "payment" | "refund" | "invoice"; resourceId: string };
