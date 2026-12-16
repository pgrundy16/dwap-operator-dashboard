import { useEffect, useState } from "react";
import { formatCurrency, formatDateTime, formatHours, formatJobTime, isPastTorontoDate } from "../lib/formatters";
import { StatusPill } from "./StatusPill";
import { emailHref, phoneHref } from "../lib/contactLinks";
import { BillingPanel } from "./BillingPanel";
import { CommunicationPanel } from "./CommunicationPanel";
import { TerminalPanel } from "./TerminalPanel";

function Field({ label, value, className = "" }) {
  return (
    <div className={`detail-field ${className}`.trim()}>
      <span>{label}</span>
      <strong>{value || "Not set"}</strong>
    </div>
  );
}

export function JobDetail({
  job,
  quoteDraft,
  onQuoteChange,
  onSendDeposit,
  onVerifyDeposit,
  onBillingAction,
  onCommunicationAction,
  onTerminalAction,
  onSave,
  onConfirm,
  onComplete,
  isSaving,
  isReadOnly = false,
}) {
  const [touched, setTouched] = useState({});
  const [requiredAction, setRequiredAction] = useState("");
  const [paymentId, setPaymentId] = useState("");
  useEffect(() => { setTouched({}); setRequiredAction(""); setPaymentId(""); }, [job.requestId]);
  const pendingTerminal = Boolean(job.terminalState?.pending);
  const editsDisabled = isSaving || isReadOnly || pendingTerminal;
  const evidence = job.squareDepositEvidence;
  const savedPaymentId = evidence?.paymentId || "";
  const depositEvidenceStale = evidence?.expectedDepositCents !== Math.round(job.depositAmount * 100);
  const squareOutcome = evidence?.outcome
    ? depositEvidenceStale ? "Deposit changed — recheck required" : evidence.outcome.replaceAll("_", " ")
    : "Not checked";
  const quote = quoteDraft.quoteTotal === "" ? null : Number(quoteDraft.quoteTotal);
  const deposit = quoteDraft.depositAmount === "" ? null : Number(quoteDraft.depositAmount);
  const quoteError = requiredAction === "quote" && quote === null ? "Enter the quote total." : quote !== null && (!Number.isFinite(quote) || quote < 0) ? "Enter a nonnegative quote." : "";
  const depositError = requiredAction === "quote" && deposit === null ? "Enter the deposit amount." : deposit !== null && (!Number.isFinite(deposit) || deposit < 0)
    ? "Enter a nonnegative deposit."
    : deposit !== null && quote !== null && deposit > quote ? "Deposit cannot exceed the quote." : "";
  const actualError = quoteDraft.actualDurationHours === ""
    ? (requiredAction === "done" ? "Enter actual duration before marking done." : "")
    : Number(quoteDraft.actualDurationHours) <= 0 ? "Actual duration must be greater than zero." : "";
  const estimateError = quoteDraft.estimatedTimeHours !== "" && Number(quoteDraft.estimatedTimeHours) <= 0 ? "Estimated duration must be greater than zero." : "";
  const pastDate = isPastTorontoDate(quoteDraft.preferredDate);
  const accessSummary = [
    job.elevatorAtPickup ? "Elevator at pickup" : "No pickup elevator",
    job.elevatorAtDropoff ? "Elevator at dropoff" : "No dropoff elevator",
    job.stairsInvolved ? "Stairs involved" : "No stairs",
  ];

  return (
    <section className="detail-panel">
      <div className="detail-panel__header">
        <div>
          <p className="detail-panel__eyebrow">Live job control</p>
          <h2>{job.customerName}</h2>
        </div>
        <div className="detail-panel__header-meta">
          <span className="detail-panel__job-id">{job.jobId}</span>
          <StatusPill status={job.status} />
        </div>
      </div>

      <div className="detail-panel__hero">
        <div className="detail-panel__hero-copy">
          <p className="detail-panel__service">{job.serviceType}</p>
          <h3>{formatJobTime(job.preferredDate, job.preferredTime)}</h3>
          <p className="detail-panel__route">
            {job.pickupAddress}
            {job.dropoffAddress ? ` -> ${job.dropoffAddress}` : ""}
          </p>
        </div>
        <div className="detail-panel__hero-grid">
          <Field label="Request ID" value={job.requestId} className="detail-field--card" />
          <Field label="Helpers" value={job.helpersNeeded} className="detail-field--card" />
          <Field
            label="Estimated Time"
            value={formatHours(job.estimatedTimeHours)}
            className="detail-field--card"
          />
          <Field
            label="Actual Time"
            value={formatHours(job.actualDurationHours)}
            className="detail-field--card"
          />
          <Field label="Quote" value={formatCurrency(job.quoteTotal)} className="detail-field--card" />
          <Field
            label={["LOST", "CANCELLED"].includes(job.status) ? "Recorded balance" : "Balance"}
            value={formatCurrency(job.balanceDue)}
            className="detail-field--card"
          />
        </div>
      </div>

      <div className="detail-layout">
        <div className="detail-stack">
          <article className="detail-section">
            <div className="detail-section__title-row">
              <h3>Customer</h3>
            </div>
            <div className="detail-meta-grid">
              <div className="detail-field detail-field--card"><span>Phone</span><strong>{phoneHref(job.phone) ? <a href={phoneHref(job.phone)}>{job.phone}</a> : job.phone || "Not set"}</strong></div>
              <div className="detail-field detail-field--card"><span>Email</span><strong>{emailHref(job.email) ? <a href={emailHref(job.email)}>{job.email}</a> : job.email || "Not set"}</strong></div>
              <Field
                label="Submitted"
                value={formatDateTime(job.submittedAt)}
                className="detail-field--card"
              />
              <Field
                label="Deposit (operator marked)"
                value={job.depositPaid ? "Marked paid" : "Not marked paid"}
                className="detail-field--card"
              />
            </div>
            <div className="flag-list flag-list--compact">
              {accessSummary.map((item) => (
                <span key={item}>{item}</span>
              ))}
            </div>
          </article>

          <article className="detail-section">
            <div className="detail-section__title-row">
              <h3>Scope and Notes</h3>
            </div>
            <div className="flag-list">
              {job.riskFlags?.length ? (
                job.riskFlags.map((flag) => <span key={flag}>{flag}</span>)
              ) : (
                <span>No special risks flagged</span>
              )}
            </div>
            <div className="detail-notes-grid">
              <Field
                label="Customer Notes"
                value={job.additionalNotes}
                className="detail-field--card detail-field--note"
              />
              <label className="quote-grid__wide">Operator Notes
                <textarea value={quoteDraft.operatorNotes} onChange={(event) => onQuoteChange("operatorNotes", event.target.value)} maxLength={5000} rows={4} disabled={editsDisabled} />
              </label>
            </div>
            <div className="service-detail-grid">
              <Field label="Pickup" value={job.pickupAddress} className="detail-field--card" />
              <Field
                label="Dropoff"
                value={job.dropoffAddress || "Pickup only"}
                className="detail-field--card"
              />
              {Object.entries(job.serviceDetails || {}).map(([key, value]) => (
                <Field
                  key={key}
                  label={key}
                  value={String(value)}
                  className="detail-field--card"
                />
              ))}
            </div>
          </article>
        </div>

        <div className="detail-stack">
          <article className="detail-section detail-section--quote">
            <div className="detail-section__title-row">
              <h3>Quote and Deposit</h3>
              <p>Record details prepared outside the dashboard.</p>
            </div>
            <div className="quote-grid">
              <label>Proposed booking date
              <input type="date" required value={quoteDraft.preferredDate} onChange={(e) => onQuoteChange("preferredDate", e.target.value)} disabled={editsDisabled} />
              {pastDate && <span className="field-warning">This date is in the past in Toronto. You can still save it.</span>}
              </label>
              <label>Proposed booking time
              <input type="time" required value={quoteDraft.preferredTime} onChange={(e) => onQuoteChange("preferredTime", e.target.value)} disabled={editsDisabled} />
              </label>
              <label>Actual duration (hours)
                <input type="number" min="0.01" max="1000" step="any" aria-invalid={Boolean(actualError)} value={quoteDraft.actualDurationHours} onChange={(e) => onQuoteChange("actualDurationHours", e.target.value)} disabled={editsDisabled} />
              </label>
              <label>Estimated duration (hours)
                <input type="number" min="0.01" max="24" step="any" aria-invalid={Boolean(estimateError)} value={quoteDraft.estimatedTimeHours} onChange={(e) => onQuoteChange("estimatedTimeHours", e.target.value)} disabled={editsDisabled || job.status === "DONE"} />
                {estimateError && <span className="field-error" role="alert">{estimateError}</span>}
              </label>
              <label className="quote-grid__wide">
                <input type="checkbox" checked={quoteDraft.balanceCollected} onChange={(e) => onQuoteChange("balanceCollected", e.target.checked)} disabled={editsDisabled} />
                Balance collected (operator-verified; not Square verified)
              </label>
              <label>
                Quote Total
                <input
                  type="number"
                  inputMode="decimal"
                  value={quoteDraft.quoteTotal}
                  onChange={(event) => onQuoteChange("quoteTotal", event.target.value)}
                  onBlur={() => setTouched((current) => ({ ...current, quote: true }))}
                  aria-invalid={Boolean(touched.quote && quoteError)}
                  disabled={editsDisabled || Boolean(job.squareBilling?.intent)}
                  placeholder="650"
                />
                {touched.quote && quoteError && <span className="field-error" role="alert">{quoteError}</span>}
              </label>
              <label>
                Deposit Amount
                <input
                  type="number"
                  inputMode="decimal"
                  value={quoteDraft.depositAmount}
                  onChange={(event) => onQuoteChange("depositAmount", event.target.value)}
                  onBlur={() => setTouched((current) => ({ ...current, deposit: true }))}
                  aria-invalid={Boolean(touched.deposit && depositError)}
                  disabled={editsDisabled || Boolean(job.squareBilling?.intent)}
                  placeholder="200"
                />
                {touched.deposit && depositError && <span className="field-error" role="alert">{depositError}</span>}
              </label>
              <label>
                Balance Due
                <input
                  type="number"
                  inputMode="decimal"
                  value={quoteDraft.balanceDue}
                  readOnly
                  aria-label="Calculated balance due"
                  disabled={editsDisabled}
                  placeholder="450"
                />
              </label>
              <label className="quote-grid__wide">
                Deposit Link
                <input
                  type="url"
                  value={quoteDraft.depositLink}
                  onChange={(event) => onQuoteChange("depositLink", event.target.value)}
                  disabled={editsDisabled}
                  placeholder="https://square.link/..."
                />
              </label>
            </div>

            <div className="quote-actions">
              <button className="button button--primary" type="button" onClick={onSave} disabled={editsDisabled || !["NEW", "DEPOSIT_SENT", "CONFIRMED", "DONE"].includes(job.status)}>Save booking edits</button>
              <button className="button button--secondary" type="button" onClick={() => { setRequiredAction("quote"); setTouched({ quote: true, deposit: true }); onSendDeposit(); }} disabled={editsDisabled || job.status !== "NEW"}>
                Record Quote and Deposit
              </button>
              <button className="button button--secondary" type="button" onClick={onConfirm} disabled={editsDisabled || job.status !== "DEPOSIT_SENT"}>
                Mark Confirmed
              </button>
              <button className="button button--ghost" type="button" onClick={() => { setRequiredAction("done"); onComplete(); }} disabled={editsDisabled || job.status !== "CONFIRMED"}>
                Mark Done
              </button>
            </div>

            <div className="quote-summary">
              <Field label="Square Sandbox deposit (as of last check)" value={squareOutcome} className="detail-field--card" />
              <Field label="Square checked at" value={formatDateTime(evidence?.checkedAt)} className="detail-field--card" />
              <Field label="Square payment ID" value={savedPaymentId} className="detail-field--card" />
            </div>
            <p>Checks one Sandbox card payment against the saved deposit and Request ID. Save deposit edits first. This legacy lookup is separate from invoice billing and operator attestations. Once invoice billing starts, use Reconcile Square payments below. Recheck standalone payments to detect later changes or refunds.</p>
            <label>Square Sandbox payment ID
              <input type="text" value={savedPaymentId || paymentId} onChange={(event) => setPaymentId(event.target.value)} maxLength={128} disabled={isSaving || isReadOnly || pendingTerminal || Boolean(savedPaymentId) || Boolean(job.squareBilling?.intent)} />
            </label>
            <div className="quote-actions">
              <button className="button button--secondary" type="button" onClick={() => onVerifyDeposit((savedPaymentId || paymentId).trim())} disabled={isSaving || isReadOnly || (pendingTerminal && !savedPaymentId) || Boolean(job.squareBilling?.intent) || (!["DEPOSIT_SENT", "CONFIRMED", "DONE"].includes(job.status) && !(["LOST", "CANCELLED"].includes(job.status) && Boolean(savedPaymentId))) || !(job.depositAmount > 0) || !/^[A-Za-z0-9_-]{1,128}$/.test((savedPaymentId || paymentId).trim())}>
                Check Square Sandbox deposit
              </button>
            </div>

            <div className="quote-summary">
              <Field label="Quote" value={formatCurrency(job.quoteTotal)} className="detail-field--card" />
              <Field
                label="Deposit"
                value={formatCurrency(job.depositAmount)}
                className="detail-field--card"
              />
              <Field label="Balance" value={formatCurrency(job.balanceDue)} className="detail-field--card" />
              <Field
                label="Deposit Details Recorded"
                value={formatDateTime(job.depositSentAt)}
                className="detail-field--card"
              />
              <Field
                label="Confirmed"
                value={formatDateTime(job.confirmedAt)}
                className="detail-field--card"
              />
              <Field
                label="Completed"
                value={formatDateTime(job.completedAt)}
                className="detail-field--card"
              />
            </div>
          </article>
          <BillingPanel key={job.requestId} job={job} isSaving={isSaving} isReadOnly={isReadOnly} onAction={onBillingAction} />
          <CommunicationPanel key={`communication-${job.requestId}`} job={job} isSaving={isSaving} isReadOnly={isReadOnly} onAction={onCommunicationAction} />
          <TerminalPanel key={`terminal-${job.requestId}`} job={job} isSaving={isSaving} isReadOnly={isReadOnly} onAction={onTerminalAction} />
        </div>
      </div>
    </section>
  );
}
