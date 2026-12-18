import { memo, useState } from "react";
import { formatCurrency, formatDate, formatDateTime } from "../lib/formatters";
import { useOperator } from "../lib/operatorContext";

const label = (value) => typeof value === "string" ? value.replaceAll("_", " ") : "Not checked";
const money = (cents) => Number.isSafeInteger(cents) ? formatCurrency(cents / 100) : "Not checked";

export const BillingPanel = memo(function BillingPanel({ job, isSaving, isReadOnly, onAction }) {
  const [invoiceId, setInvoiceId] = useState("");
  const isAdmin = useOperator().role === "admin";
  const billing = job.squareBilling || {};
  const pending = job.terminalState?.pending;
  const disabled = isSaving || isReadOnly || Boolean(pending) || !["DEPOSIT_SENT", "CONFIRMED", "DONE"].includes(job.status) || !(job.quoteTotal > 0) || job.depositAmount === null;
  const reconcileDisabled = isSaving || isReadOnly || !["DEPOSIT_SENT", "CONFIRMED", "DONE", "LOST", "CANCELLED"].includes(job.status) || !billing.invoiceId;
  const stale = billing.intent && (billing.intent.quoteCents !== Math.round(job.quoteTotal * 100) || billing.intent.depositCents !== Math.round(job.depositAmount * 100));
  const hasInvoice = Boolean(billing.invoiceId || billing.intent || billing.status);
  const primary = [
    ["Invoice status", label(billing.status)],
    ["Deposit evidence", stale ? "Amounts changed — reconcile" : label(billing.depositOutcome)],
    ["Balance evidence", stale ? "Amounts changed — reconcile" : label(billing.balanceOutcome)],
    ["Completed card funds, net of refunds", money(billing.cardPaidCents)],
    ["Quote not covered by verified card funds", money(billing.outstandingCents)],
    ["Refunded", money(billing.refundedCents)],
  ];
  const identifiers = [
    ["Invoice deposit due", billing.intent?.depositDueDate ? formatDate(billing.intent.depositDueDate) : "Not set"],
    ["Invoice balance due", billing.intent?.balanceDueDate ? formatDate(billing.intent.balanceDueDate) : "Not set"],
    ["Invoice timezone", billing.intent?.locationTimezone || "Not checked"],
    ["Checked at", billing.checkedAt ? formatDateTime(billing.checkedAt) : "Not checked"],
    ["Customer ID", billing.customerId || "Not associated"],
    ["Order ID", billing.orderId || "Not associated"],
    ["Invoice ID", billing.invoiceId || "Not associated"],
  ];
  return (
    <article className="detail-section billing-panel">
      <h3>Square Sandbox billing</h3>
      {pending && <p role="status">Invoice creation and association are paused while {pending.target} is pending. {billing.invoiceId ? "You can still reconcile the associated invoice." : "There is no associated invoice to reconcile."}</p>}
      <p>Saved quote {formatCurrency(job.quoteTotal)}, deposit {formatCurrency(job.depositAmount)}, balance {formatCurrency((job.quoteTotal || 0) - (job.depositAmount || 0))}. Creation locks these amounts and generates one manually shared invoice. No email, text or automatic charge is sent.</p>
      {hasInvoice ? <dl className="detail-meta-grid">{primary.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
        : <p className="billing-empty">No Square invoice yet. Creating one locks the saved quote and deposit amounts.</p>}
      <details className="billing-details">
        <summary>{hasInvoice ? "Square invoice details" : "Square invoice fields"}</summary>
        {hasInvoice ? null : <dl className="detail-meta-grid">{primary.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>}
        <dl className="detail-meta-grid">{identifiers.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
      </details>
      <p>Square evidence is an as-of snapshot, separate from operator deposit/balance attestations. The uncovered quote amount is not the invoice amount due: refunds and external payments require review. Reconcile after payment, cancellation or refund.</p>
      {billing.lastError && <p role="alert">Last billing attempt: {billing.lastError}</p>}
      {billing.invoiceDateCorrection && <p>Invoice due dates were corrected after Square rejected an earlier date. Customer, order and quoted amounts were retained.</p>}
      {!pending && billing.publicUrl && /^https:\/\/(?:squareup\.com|squareupsandbox\.com)\/pay-invoice\//.test(billing.publicUrl) && <p><a href={billing.publicUrl} target="_blank" rel="noreferrer">Open Square Sandbox invoice payment page</a></p>}
      <div className="quote-actions">
        <button type="button" className="button button--secondary" disabled={disabled} onClick={() => onAction("createBilling")}>Create / resume Sandbox invoice</button>
        <button type="button" className="button button--secondary" disabled={reconcileDisabled} onClick={() => onAction("reconcileBilling")}>Reconcile Square payments</button>
      </div>
      {isAdmin ? <details>
        <summary>Recover an existing invoice</summary>
        <p>Inspect Square using this booking’s Request ID first. Enter the existing invoice ID to recover a lost creation response. The server checks its order, location and amounts and refuses replacement. If Square offers cancellation and refund together, complete that action there, then reconcile here.</p>
        <label>Existing Square Sandbox invoice ID
          <input type="text" value={invoiceId} onChange={event => setInvoiceId(event.target.value)} maxLength={192} disabled={disabled} />
        </label>
        <button type="button" className="button button--secondary" disabled={disabled || !/^[A-Za-z0-9_:-]{1,192}$/.test(invoiceId)} onClick={() => onAction("linkBilling", invoiceId)}>Check and associate existing invoice</button>
      </details> : <p className="muted">Associating an existing invoice needs an administrator.</p>}
      {Array.isArray(billing.payments) && billing.payments.length > 0 && <ul>{billing.payments.map(payment => <li key={payment.paymentId}>{payment.paymentId}: {label(payment.status)}, {money(payment.amountCents)}, refunded {money(payment.refundedCents)}</li>)}</ul>}
    </article>
  );
});
