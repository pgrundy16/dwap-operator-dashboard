import { useEffect, useState } from "react";
import { formatCurrency, formatDateTime } from "../lib/formatters";

const LOST_REASONS = [["PRICE", "Price"], ["NO_RESPONSE", "No response"], ["SCHEDULE", "Schedule"], ["SERVICE_FIT", "Service fit"], ["OTHER", "Other"]];
const CANCEL_REASONS = [["CUSTOMER_REQUEST", "Customer request"], ["WEATHER", "Weather"], ["STAFFING", "Staffing"], ["DUPLICATE", "Duplicate"], ["OTHER", "Other"]];

export function TerminalPanel({ job, isSaving, isReadOnly, onAction }) {
  const pending = job.terminalState?.pending;
  const terminal = ["LOST", "CANCELLED"].includes(job.status);
  const action = pending?.target === "LOST" || (!pending && ["NEW", "DEPOSIT_SENT", "LOST"].includes(job.status)) ? "markLost" : "cancelBooking";
  const choices = action === "markLost" ? LOST_REASONS : CANCEL_REASONS;
  const last = job.terminalState?.history?.at(-1);
  const [reasonCode, setReasonCode] = useState(choices[0][0]);
  const [reasonNote, setReasonNote] = useState("");
  useEffect(() => { setReasonCode(pending?.reasonCode || last?.reasonCode || (action === "markLost" ? "PRICE" : "CUSTOMER_REQUEST")); setReasonNote(pending?.reasonNote || last?.reasonNote || ""); }, [job.requestId, job.status, pending?.startedAt, last?.at, action]);
  const displayedReasonCode = pending?.reasonCode ?? reasonCode;
  const displayedReasonNote = pending?.reasonNote ?? reasonNote;
  const valid = displayedReasonNote.trim().length >= 5 && displayedReasonNote.length <= 500;
  const review = job.terminalState?.financialReview;
  async function submit() {
    const operation = terminal && !pending ? "correctTerminalReason" : action;
    const label = operation === "markLost" ? "mark this lead lost and remove its lead event" : operation === "cancelBooking" ? "cancel this confirmed booking and release its Jobs calendar capacity" : "correct the recorded terminal reason";
    if (!window.confirm(`Confirm you want to ${label}? Financial review and customer messaging remain separate manual actions.`)) return;
    await onAction(operation, displayedReasonCode, displayedReasonNote.trim());
  }
  return <article className="detail-section terminal-panel">
    <div className="detail-section__title-row"><h3>Lost and cancellation</h3><p>Keep the booking, payment evidence and event identities for review.</p></div>
    <p>LOST closes an unconfirmed lead. CANCELLED closes a confirmed booking and releases its Jobs calendar time. Neither changes Square payment facts or sends a customer message.</p>
    {pending && <p role="alert">{pending.target} is pending from {formatDateTime(pending.startedAt)}. Check calendar and Sheets, then retry with the saved reason. Do not start a different transition.</p>}
    {terminal && <p><strong>{job.status}</strong> recorded {formatDateTime(last?.at)}. Individual attribution is unavailable with the shared dashboard session. Use a reason correction for mistakes; reopening requires a new reviewed workflow.</p>}
    {(["NEW", "DEPOSIT_SENT", "CONFIRMED"].includes(job.status) || pending || terminal) && <>
      <div className="communication-controls">
        <label>Reason<select value={displayedReasonCode} onChange={event => setReasonCode(event.target.value)} disabled={isSaving || isReadOnly || Boolean(pending)}>{choices.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
        <label>Details<textarea value={displayedReasonNote} onChange={event => setReasonNote(event.target.value)} rows={3} maxLength={500} disabled={isSaving || isReadOnly || Boolean(pending)} /></label>
      </div>
      <div className="quote-actions"><button type="button" className="button button--secondary" disabled={isSaving || isReadOnly || !valid} onClick={submit}>{pending ? `Retry ${pending.target.toLowerCase()} transition` : terminal ? "Correct reason" : action === "markLost" ? "Mark lead lost" : "Cancel confirmed booking"}</button></div>
    </>}
    {review && <div className="communication-preview"><h4>Financial review at transition</h4><p>Card funds observed: {formatCurrency(review.cardFundsCentsAtTransition / 100)}. Evidence checked: {formatDateTime(review.evidenceCheckedAt)}.</p><ul><li>Invoice: {review.invoiceReviewRequired ? "Review or cancel it in Square, then reconcile." : "No saved invoice intent."}</li><li>Refund: {review.refundReviewRequired ? "Review collected funds and any refund obligation." : "No verified card funds at transition."}</li><li>Balance: {review.balanceReviewRequired ? "Review any outstanding balance or collection attestation under the cancellation policy." : "No recorded balance review flag."}</li></ul><p>This is an as-of checklist. Reconcile Square after external changes.</p></div>}
    {Array.isArray(job.terminalState?.history) && job.terminalState.history.length > 0 && <><h4>Terminal history</h4><ol className="communication-history">{[...job.terminalState.history].reverse().map((item, index) => <li key={`${item.at}-${index}`}>{item.correction ? "Reason correction" : item.target} · {item.reasonCode} · {item.reasonNote} · {formatDateTime(item.at)} · authenticated shared session</li>)}</ol></>}
  </article>;
}
