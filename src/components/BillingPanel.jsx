import { useState } from "react";
import { formatCurrency, formatDate, formatDateTime } from "../lib/formatters";

const label = (value) => typeof value === "string" ? value.replaceAll("_", " ") : "Not checked";
const money = (cents) => Number.isSafeInteger(cents) ? formatCurrency(cents / 100) : "Not checked";

export function BillingPanel({ job, isSaving, isReadOnly, onAction }) {
  const [invoiceId, setInvoiceId] = useState("");
  const billing = job.squareBilling || {};
  const pending = job.terminalState?.pending;
  const disabled = isSaving || isReadOnly || Boolean(pending) || !["DEPOSIT_SENT", "CONFIRMED", "DONE"].includes(job.status) || !(job.quoteTotal > 0) || job.depositAmount === null;
  const reconcileDisabled = isSaving || isReadOnly || !["DEPOSIT_SENT", "CONFIRMED", "DONE", "LOST", "CANCELLED"].includes(job.status) || !billing.invoiceId;
  const stale = billing.intent && (billing.intent.quoteCents !== Math.round(job.quoteTotal * 100) || billing.intent.depositCents !== Math.round(job.depositAmount * 100));
  return (
    <article className="detail-section billing-panel">
      <h3>Square Sandbox billing</h3>
      {pending && <p role="status">Invoice creation and association are paused while {pending.target} is pending. {billing.invoiceId ? "You can still reconcile the associated invoice." : "There is no associated invoice to reconcile."}</p>}
      <p>Saved quote {formatCurrency(job.quoteTotal)}, deposit {formatCurrency(job.depositAmount)}, balance {formatCurrency((job.quoteTotal || 0) - (job.depositAmount || 0))}. Creation locks these amounts and generates one manually shared invoice. No email, text or automatic charge is sent.</p>
      <dl className="detail-meta-grid">
        <div><dt>Invoice status</dt><dd>{label(billing.status)}</dd></div>
        <div><dt>Invoice deposit due</dt><dd>{billing.intent?.depositDueDate ? formatDate(billing.intent.depositDueDate) : "Not set"}</dd></div>
        <div><dt>Invoice balance due</dt><dd>{billing.intent?.balanceDueDate ? formatDate(billing.intent.balanceDueDate) : "Not set"}</dd></div>
        <div><dt>Invoice timezone</dt><dd>{billing.intent?.locationTimezone || "Not checked"}</dd></div>
        <div><dt>Deposit evidence</dt><dd>{stale ? "Amounts changed — reconcile" : label(billing.depositOutcome)}</dd></div>
        <div><dt>Balance evidence</dt><dd>{stale ? "Amounts changed — reconcile" : label(billing.balanceOutcome)}</dd></div>
        <div><dt>Completed card funds, net of refunds</dt><dd>{money(billing.cardPaidCents)}</dd></div>
        <div><dt>Quote not covered by verified card funds</dt><dd>{money(billing.outstandingCents)}</dd></div>
        <div><dt>Refunded</dt><dd>{money(billing.refundedCents)}</dd></div>
        <div><dt>Checked at</dt><dd>{billing.checkedAt ? formatDateTime(billing.checkedAt) : "Not checked"}</dd></div>
        <div><dt>Customer ID</dt><dd>{billing.customerId || "Not associated"}</dd></div>
        <div><dt>Order ID</dt><dd>{billing.orderId || "Not associated"}</dd></div>
        <div><dt>Invoice ID</dt><dd>{billing.invoiceId || "Not associated"}</dd></div>
      </dl>
      <p>Square evidence is an as-of snapshot, separate from operator deposit/balance attestations. The uncovered quote amount is not the invoice amount due: refunds and external payments require review. Reconcile after payment, cancellation or refund.</p>
      {billing.lastError && <p role="alert">Last billing attempt: {billing.lastError}</p>}
      {billing.invoiceDateCorrection && <p>Invoice due dates were corrected after Square rejected an earlier date. Customer, order and quoted amounts were retained.</p>}
      {!pending && billing.publicUrl && /^https:\/\/(?:squareup\.com|squareupsandbox\.com)\/pay-invoice\//.test(billing.publicUrl) && <p><a href={billing.publicUrl} target="_blank" rel="noreferrer">Open Square Sandbox invoice payment page</a></p>}
      <div className="quote-actions">
        <button type="button" className="button button--secondary" disabled={disabled} onClick={() => onAction("createBilling")}>Create / resume Sandbox invoice</button>
        <button type="button" className="button button--secondary" disabled={reconcileDisabled} onClick={() => onAction("reconcileBilling")}>Reconcile Square payments</button>
      </div>
      <details>
        <summary>Recover an existing invoice</summary>
        <p>Inspect Square using this booking’s Request ID first. Enter the existing invoice ID to recover a lost creation response. The server checks its order, location and amounts and refuses replacement. If Square offers cancellation and refund together, complete that action there, then reconcile here.</p>
        <label>Existing Square Sandbox invoice ID
          <input type="text" value={invoiceId} onChange={event => setInvoiceId(event.target.value)} maxLength={192} disabled={disabled} />
        </label>
        <button type="button" className="button button--secondary" disabled={disabled || !/^[A-Za-z0-9_:-]{1,192}$/.test(invoiceId)} onClick={() => onAction("linkBilling", invoiceId)}>Check and associate existing invoice</button>
      </details>
      {Array.isArray(billing.payments) && billing.payments.length > 0 && <ul>{billing.payments.map(payment => <li key={payment.paymentId}>{payment.paymentId}: {label(payment.status)}, {money(payment.amountCents)}, refunded {money(payment.refundedCents)}</li>)}</ul>}
    </article>
  );
}
