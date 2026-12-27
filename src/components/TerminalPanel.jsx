import { memo, useEffect, useState } from "react";
import { bookingLines, formatCurrency, formatDateTime } from "../lib/formatters";
import { useConfirm } from "./ConfirmSheet";
import { useOperator } from "../lib/operatorContext";
import { isCalledOff } from "../lib/stages";
import { SectionTitle } from "./SectionTitle";

const LOST_REASONS = [["PRICE", "Price"], ["NO_RESPONSE", "No response"], ["SCHEDULE", "Schedule"], ["SERVICE_FIT", "Service fit"], ["OTHER", "Other"]];
const STATUS_WORD = { LOST: "Lost", CANCELLED: "Cancelled" };
const CANCEL_REASONS = [["CUSTOMER_REQUEST", "Customer request"], ["WEATHER", "Weather"], ["STAFFING", "Staffing"], ["DUPLICATE", "Duplicate"], ["OTHER", "Other"]];

// "9:00 a.m." already ends a sentence.
const sentenceEnd = (text) => (text.endsWith(".") ? text : `${text}.`);
const REASON_WORD = Object.fromEntries([...LOST_REASONS, ...CANCEL_REASONS]);
// The server refuses a shorter note.
const NOTE_MIN = 5;

export const TerminalPanel = memo(function TerminalPanel({ job, isSaving, isReadOnly, onAction, isDirty = false, onDiscard }) {
  const confirm = useConfirm();
  const isAdmin = useOperator().role === "admin";
  const pending = job.terminalState?.pending;
  const terminal = isCalledOff(job.status);
  const action = pending?.target === "LOST" || (!pending && ["NEW", "DEPOSIT_SENT", "LOST"].includes(job.status)) ? "markLost" : "cancelBooking";
  const choices = action === "markLost" ? LOST_REASONS : CANCEL_REASONS;
  const last = job.terminalState?.history?.at(-1);
  const [reasonCode, setReasonCode] = useState("");
  const [reasonNote, setReasonNote] = useState("");
  useEffect(() => { setReasonCode(pending?.reasonCode || last?.reasonCode || ""); setReasonNote(pending?.reasonNote || last?.reasonNote || ""); }, [job.requestId, job.status, pending?.startedAt, pending?.reasonCode, pending?.reasonNote, last?.at, last?.reasonCode, last?.reasonNote, action]);
  const displayedReasonCode = pending?.reasonCode ?? reasonCode;
  const displayedReasonNote = pending?.reasonNote ?? reasonNote;
  const valid = Boolean(displayedReasonCode) && displayedReasonNote.trim().length >= NOTE_MIN && displayedReasonNote.length <= 500;
  const review = job.terminalState?.financialReview;
  async function submit() {
    // Settle unsaved edits before asking anything else, so the closing step is never approved and then refused.
    if (isDirty && !pending && !await onDiscard?.()) return;
    const operation = terminal && !pending ? "correctTerminalReason" : action;
    const copy = {
      markLost: { title: "Mark lead lost", will: ["Close this unconfirmed lead as Lost. It cannot be reopened here", "Remove its lead calendar event"], confirmLabel: "Mark lead lost" },
      cancelBooking: { title: "Cancel confirmed booking", will: ["Close this booking as Cancelled. It cannot be reopened here", "Release its Jobs calendar time"], confirmLabel: "Cancel booking" },
      correctTerminalReason: { title: "Correct the recorded reason", will: ["Add a reason correction to the history"], confirmLabel: "Save correction" },
    }[operation];
    if (!await confirm({
      title: copy.title,
      question: "Any refund and any message to the customer are still yours to do.",
      details: [...bookingLines(job), ["Reason", (choices.find(([value]) => value === displayedReasonCode) || [displayedReasonCode, displayedReasonCode])[1]]],
      will: copy.will,
      willNot: ["Change Square payments", "Message the customer"],
      confirmLabel: copy.confirmLabel,
    })) return;
    await onAction(operation, displayedReasonCode, displayedReasonNote.trim());
  }
  return <article className="detail-section terminal-panel">
    <SectionTitle title="Lost and cancellation">Close work that will not go ahead. Its history and payment records are kept.</SectionTitle>
    <p>Lost closes an unconfirmed lead. Cancelled closes a confirmed booking and frees its Jobs calendar time. Neither changes Square payments or messages the customer.</p>
    {pending && <p role="alert">{pending.target === "LOST" ? "Marking this lead lost" : "Cancelling this booking"} started {formatDateTime(pending.startedAt)} and has not finished. Check the calendar and the sheet, then retry with the saved reason.</p>}
    {terminal && <p><strong>{STATUS_WORD[job.status]}</strong> recorded {sentenceEnd(formatDateTime(last?.at))} The dashboard sign-in is shared, so it cannot say who did this. You can correct the reason. A closed booking cannot be reopened here.</p>}
    {(["NEW", "DEPOSIT_SENT", "CONFIRMED"].includes(job.status) || pending || terminal) && <>
      <div className="communication-controls">
        <label>Reason<select value={displayedReasonCode} onChange={event => setReasonCode(event.target.value)} disabled={isSaving || isReadOnly || Boolean(pending)} required>{displayedReasonCode ? null : <option value="">Choose a reason</option>}{choices.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
        <label>Details<textarea value={displayedReasonNote} onChange={event => setReasonNote(event.target.value)} rows={3} maxLength={500} disabled={isSaving || isReadOnly || Boolean(pending)} aria-describedby="terminal-note-hint" /><span className="field-hint" id="terminal-note-hint">Choose a reason and add a short note, at least {NOTE_MIN} characters.{isDirty && !pending ? " This booking has unsaved edits. Save them first if you want to keep them." : ""}</span></label>
      </div>
      <div className="quote-actions"><button type="button" className="button button--secondary" disabled={isSaving || isReadOnly || !valid || (terminal && !pending && !isAdmin)} onClick={submit} title={terminal && !pending && !isAdmin ? "Correcting a recorded reason needs an administrator." : undefined}>{pending ? `Retry ${pending.target.toLowerCase()} transition` : terminal ? "Correct reason" : action === "markLost" ? "Mark lead lost" : "Cancel confirmed booking"}</button></div>
    </>}
    {review && <div className="communication-preview"><h4>Financial review at transition</h4><p>Card funds observed: {formatCurrency(review.cardFundsCentsAtTransition / 100)}. Evidence checked: {sentenceEnd(formatDateTime(review.evidenceCheckedAt))}</p><ul><li>Invoice: {review.invoiceReviewRequired ? "Review or cancel it in Square, then reconcile." : "No saved invoice intent."}</li><li>Refund: {review.refundReviewRequired ? "Review collected funds and any refund obligation." : "No verified card funds at transition."}</li><li>Balance: {review.balanceReviewRequired ? "Review any outstanding balance or collection attestation under the cancellation policy." : "No recorded balance review flag."}</li></ul><p>This is an as-of checklist. Reconcile Square after external changes.</p></div>}
    {Array.isArray(job.terminalState?.history) && job.terminalState.history.length > 0 && <><h4>Closing history</h4><ol className="communication-history">{[...job.terminalState.history].reverse().map((item, index) => <li key={`${item.at}-${index}`}>{item.correction ? "Reason corrected" : STATUS_WORD[item.target] || item.target} · {REASON_WORD[item.reasonCode] || item.reasonCode} · {item.reasonNote} · {formatDateTime(item.at)} · shared sign-in</li>)}</ol></>}
  </article>;
});
