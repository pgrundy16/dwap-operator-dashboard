import { useCallback, useEffect, useRef, useState } from "react";
import { decimal, draftBalance } from "../../contracts/scalars.js";
import {
  completeJob, confirmBooking, sendDeposit, verifyDeposit, createBilling, linkBilling, reconcileBilling,
  recordCommunication, markLost, cancelBooking, correctTerminalReason, updateBooking,
} from "./api";
import { messageFor } from "../components/CommunicationPanel";
import { torontoToday } from "./schedule";
import { bookingLines, formatCurrency, formatJobTime } from "./formatters";
import { confirmedMessage, doneMessage } from "./outcomes";
import { findConflicts, isDepositUnpaid } from "./jobMetrics";
import { paymentEvidence, paymentStatus } from "./paymentStatus";
import {
  hasCommunicationOutcome, hasConfirmedCalendarEvent, hasPersistedActionReceipt, hasRecoveredInvoice,
  matchesExpectedFields, recoverSavedJob,
} from "./actionRecovery";
import { buildQuoteDraft } from "./draft";
import { isDraftDirty } from "./useBookingDraft";
import { StaleSessionError } from "./useJobs";

const UNVERIFIED = "The last change to this booking could not be verified. Refresh and check its saved state before trying again.";

function errorText(error, fallback = "The result could not be verified. Refresh and inspect the saved booking before retrying.") {
  return typeof error?.message === "string" && error.message.trim() ? error.message : fallback;
}

// Every save, transition and payment or message record the operator can start. One command runs at a time and is
// pinned to the Request ID, session and form values present when it began. It reports only while that session is
// still the current one, verifies the result by reading the booking back, and after an unverified outcome refuses
// another change to the same booking until a newer list read has landed.
export function useJobActions({ session, store, selectedJob, jobs, draft, getDraft, confirm, demo, onOutcome, onClosed }) {
  const [isSaving, setIsSaving] = useState(false);
  const [actionError, setActionError] = useState("");
  // Which step the message is about. "Did not finish" is all that is known: the server may still have done part of it.
  const [failedStep, setFailedStep] = useState("");
  const busy = useRef(null);
  const unknown = useRef(null);

  // Whatever belonged to the previous session is gone with it.
  useEffect(() => {
    setIsSaving(false);
    setActionError("");
    unknown.current = null;
  }, [session.generation]);

  function scope() {
    const generation = session.generation;
    const live = () => session.isCurrent(generation);
    let sent = false;
    let unresolved = false;
    return {
      live,
      setError(message) {
        if (!live()) return;
        if (sent) unresolved = Boolean(message);
        setActionError(message);
      },
      setOutcome(message) { if (live()) onOutcome(message); },
      setBusy(value) { if (value ? live() : true) setIsSaving(value); },
      lock(message) { if (live()) session.lock(message); },
      reload: (requestId) => store.readBack(requestId, generation),
      async reloadVerified(requestId, expectedFields) {
        const persisted = await store.readBack(requestId, generation);
        if (!matchesExpectedFields(persisted, expectedFields)) {
          const field = Object.keys(expectedFields).find((key) => (persisted[key] ?? null) !== (expectedFields[key] ?? null));
          throw new Error(`The update was sent, but the saved ${field || "state"} could not be verified. Refresh and reconcile before retrying.`);
        }
        return persisted;
      },
      // The one place a request leaves the browser. A session that has ended since the command began never writes.
      async write(send) {
        if (!live()) throw new StaleSessionError();
        sent = true;
        store.invalidate();
        return send();
      },
      isUnresolved: () => unresolved,
    };
  }

  // Administrator overrides need a second-factor check from the last five minutes. Leaves the page, so the person repeats the action on return.
  async function needsFreshFactor() {
    if (demo || !session.operator || session.hasFreshFactor?.()) return false;
    if (await confirm({
      title: "Confirm it is you",
      details: [],
      will: ["Take you to sign in again with your second factor", "Bring you back here so you can repeat this action"],
      willNot: ["Change any booking"],
      confirmLabel: "Continue",
    })) await session.stepUp();
    return true;
  }

  // What the operator approved is what is sent. If the form moved under the confirmation, ask again.
  const approvedFormHolds = (approved) => !isDraftDirty(approved, getDraft());
  const CHANGED = "The form changed while you were confirming. Review it and confirm again.";

  async function exclusive(requestId, run, blockedResult, step) {
    const holder = busy.current;
    if (holder !== null && session.isCurrent(holder)) return blockedResult;
    setFailedStep(`${step} did not finish`);
    const blocked = unknown.current;
    if (blocked && blocked.requestId === requestId && blocked.reads === store.readsApplied()) {
      setActionError(UNVERIFIED);
      return blockedResult;
    }
    const s = scope();
    const generation = session.generation;
    busy.current = generation;
    try {
      return await run(s);
    } finally {
      if (busy.current === generation) busy.current = null;
      if (s.live() && s.isUnresolved()) unknown.current = { requestId, reads: store.readsApplied() };
    }
  }

  async function saveBooking(confirmSave, s) {
    if (!selectedJob) return;
    const quoteTotal = draft.quoteTotal === "" ? null : decimal(draft.quoteTotal);
    const depositAmount = draft.depositAmount === "" ? null : decimal(draft.depositAmount);
    const actualDurationHours = draft.actualDurationHours === "" ? null : Number(draft.actualDurationHours);
    const estimatedTimeHours = draft.estimatedTimeHours === "" ? undefined : Number(draft.estimatedTimeHours);
    if (estimatedTimeHours !== undefined && (!Number.isFinite(estimatedTimeHours) || estimatedTimeHours <= 0 || estimatedTimeHours > 24)) {
      s.setError("Estimated hours must be more than 0 and no more than 24."); return;
    }
    if (actualDurationHours !== null && actualDurationHours <= 0) { s.setError("Enter the actual hours worked (more than 0)."); return; }
    if ([quoteTotal, depositAmount, actualDurationHours].some((value) => value !== null && (!Number.isFinite(value) || value < 0))) {
      s.setError("Enter amounts and hours as numbers, 0 or more."); return;
    }
    if (quoteTotal !== null && quoteTotal > 100_000_000 || depositAmount !== null && depositAmount > 100_000_000 || actualDurationHours !== null && actualDurationHours > 1000) {
      s.setError("An amount or the hours is too large. Check for an extra digit."); return;
    }
    if (!draft.preferredDate || !draft.preferredTime || !/^\d{4}-\d{2}-\d{2}$/.test(draft.preferredDate) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.preferredTime)) {
      s.setError("Choose a date and time for the booking."); return;
    }
    if (quoteTotal === null && depositAmount !== null) {
      s.setError("Record the quote first, then the deposit."); return;
    }
    if (quoteTotal !== null && depositAmount !== null && depositAmount > quoteTotal) {
      s.setError("The deposit can't be more than the quote."); return;
    }
    const payload = {
      jobId: selectedJob.jobId, requestId: selectedJob.requestId,
      preferredDate: draft.preferredDate, preferredTime: draft.preferredTime,
      ...(estimatedTimeHours !== undefined ? { estimatedTimeHours } : {}),
      quoteTotal, depositAmount, actualDurationHours,
      operatorNotes: draft.operatorNotes,
      balanceCollected: draft.balanceCollected,
    };
    if (confirmSave && !await confirm({
      title: "Save booking changes",
      details: [...bookingLines(selectedJob)],
      will: [...(draft.balanceCollected && !selectedJob.balanceCollected ? [`Mark the ${formatCurrency(selectedJob.balanceDue)} balance as collected, on your word (operator marked)`] : []), "Update the operator record with the values shown", ...(selectedJob.status === "CONFIRMED" ? ["Reschedule its calendar event"] : [])],
      willNot: [...(selectedJob.status === "NEW" && (draft.quoteTotal !== "" || draft.depositAmount !== "") ? ["Record the quote. The booking stays New until you choose Record Quote and Deposit"] : []), "Message the customer"],
      confirmLabel: "Save changes",
    })) return;
    if (confirmSave && !approvedFormHolds(draft)) { s.setError(CHANGED); return; }
    if (confirmSave) s.setBusy(true);
    s.setError("");
    const expected = {
      preferredDate: payload.preferredDate,
      preferredTime: payload.preferredTime,
      ...(estimatedTimeHours !== undefined ? { estimatedTimeHours } : {}),
      quoteTotal: payload.quoteTotal,
      depositAmount: payload.depositAmount,
      balanceDue: quoteTotal === null ? null : draftBalance(quoteTotal, depositAmount),
      operatorNotes: payload.operatorNotes,
      actualDurationHours: payload.actualDurationHours,
      balanceCollected: payload.balanceCollected,
    };
    try {
      await s.write(() => updateBooking(payload));
      return await s.reloadVerified(selectedJob.requestId, expected);
    } catch (error) {
      const saved = await recoverSavedJob(() => s.reload(selectedJob.requestId), (job) => matchesExpectedFields(job, expected));
      if (saved) return saved;
      s.setError(errorText(error));
      if (error.status === 401) s.lock("Your session expired. Sign in again.");
    } finally { if (confirmSave) s.setBusy(false); }
  }

  async function runSendDeposit(s) {
    if (!selectedJob) return;
    if (draft.quoteTotal === "" || draft.depositAmount === "") {
      s.setError("Enter both the quote total and the deposit amount (0 if none)."); return;
    }
    const quoteTotal = decimal(draft.quoteTotal);
    const depositAmount = decimal(draft.depositAmount);
    if (![quoteTotal, depositAmount].every((value) => Number.isFinite(value) && value >= 0 && value <= 100_000_000)) {
      s.setError("Enter the quote and deposit as dollar amounts, 0 or more."); return;
    }
    if (depositAmount > quoteTotal) {
      s.setError("The deposit can't be more than the quote."); return;
    }
    if (draft.depositLink.trim()) {
      try {
        const link = new URL(draft.depositLink.trim());
        if (link.protocol !== "https:" || link.username || link.password) throw new Error("Invalid link");
      } catch {
        s.setError("Paste a payment link that starts with https://."); return;
      }
    }
    const balanceDue =
      draftBalance(quoteTotal, depositAmount);
    const estimatedTimeHours = draft.estimatedTimeHours === "" ? undefined : Number(draft.estimatedTimeHours);
    if (estimatedTimeHours !== undefined && (!Number.isFinite(estimatedTimeHours) || estimatedTimeHours <= 0 || estimatedTimeHours > 24)) {
      s.setError("Estimated hours must be more than 0 and no more than 24."); return;
    }

    if (selectedJob.status !== "NEW") return s.setError("A quote can only be recorded while the booking is a new request.");
    if (!await confirm({
      title: "Record quote and deposit",
      question: "Record this quote and deposit?",
      details: [...bookingLines(selectedJob), ["Quote", formatCurrency(decimal(draft.quoteTotal))], ["Deposit", formatCurrency(decimal(draft.depositAmount))]],
      will: ["Save the schedule and notes shown", "Set the status to Quote recorded"],
      willNot: ["Send anything to the customer", "Create a Square invoice or charge a card"],
      confirmLabel: "Record quote and deposit",
    })) return;
    if (!approvedFormHolds(draft)) { s.setError(CHANGED); return; }
    s.setBusy(true);
    s.setError("");
    let scheduleAndNotesSaved = false;
    let quoteRequestCompleted = false;
    try {
      if (!await saveBooking(false, s)) return;
      scheduleAndNotesSaved = true;
      await s.write(() => sendDeposit({
        jobId: selectedJob.jobId,
        requestId: selectedJob.requestId,
        quoteTotal,
        depositAmount,
        balanceDue,
        depositLink: draft.depositLink.trim(),
      }));
      quoteRequestCompleted = true;
      await s.reloadVerified(selectedJob.requestId, {
        status: "DEPOSIT_SENT",
        preferredDate: draft.preferredDate,
        preferredTime: draft.preferredTime,
        ...(estimatedTimeHours !== undefined ? { estimatedTimeHours } : {}),
        operatorNotes: draft.operatorNotes,
        quoteTotal, depositAmount, balanceDue,
        depositLink: draft.depositLink.trim(),
      });
      s.setOutcome(`Quote recorded for ${selectedJob.customerName}. Share it with them yourself, then confirm once they accept.`);
    } catch (error) {
      try {
        await s.reloadVerified(selectedJob.requestId, {
          status: "DEPOSIT_SENT", quoteTotal, depositAmount, balanceDue,
          depositLink: draft.depositLink.trim(),
        });
        s.setError("");
        s.setOutcome(`Quote recorded for ${selectedJob.customerName}. Share it with them yourself, then confirm once they accept.`);
        return;
      } catch { /* Keep the failure unless readback proves the requested transition persisted. */ }
      const message = quoteRequestCompleted
        ? `The quote/deposit request completed, but the saved state could not be verified. Refresh and reconcile before retrying: ${errorText(error)}`
        : scheduleAndNotesSaved
          ? `Schedule and notes saved, but the quote/deposit was not recorded: ${errorText(error)}`
          : errorText(error);
      s.setError(message);
      if (error.status === 401) s.lock("Your session expired. Sign in again.");
    } finally {
      s.setBusy(false);
    }
  }

  async function runVerifyDeposit(paymentId, s) {
    if (!selectedJob) return;
    const savedDraft = buildQuoteDraft(selectedJob);
    if (isDraftDirty(savedDraft, draft)) {
      s.setError("Save your booking edits first, then check the Square deposit.");
      return;
    }
    s.setBusy(true);
    s.setError("");
    try {
      const requestId = selectedJob.requestId;
      const receipt = await s.write(() => verifyDeposit({ requestId, paymentId }));
      const persisted = await s.reload(requestId);
      if (receipt.squareDepositEvidence?.paymentId !== paymentId ||
          !hasPersistedActionReceipt(persisted, receipt, requestId, "squareDepositEvidence")) {
        throw new Error("The saved Square deposit check could not be verified.");
      }
    } catch (error) {
      s.setError(error.message);
      if (error.status === 401) s.lock("Your session expired. Sign in again.");
    } finally { s.setBusy(false); }
  }

  async function runBillingAction(action, invoiceId, s) {
    if (!selectedJob) return;
    const savedDraft = buildQuoteDraft(selectedJob);
    if (isDraftDirty(savedDraft, draft)) {
      s.setError("Save your booking edits first, then use Square billing.");
      return;
    }
    if (action === "createBilling" && !await confirm({
      title: "Create Square Sandbox invoice",
      details: [...bookingLines(selectedJob), ["Quote", formatCurrency(selectedJob.quoteTotal)], ["Deposit", formatCurrency(selectedJob.depositAmount)], ["Balance", formatCurrency(selectedJob.quoteTotal - selectedJob.depositAmount)]],
      will: ["Create or resume one invoice for this Request ID", "Publish a payment link you share yourself"],
      willNot: ["Email or text the customer", "Charge a card automatically"],
      confirmLabel: "Create invoice",
    })) return;
    if (action === "linkBilling" && await needsFreshFactor()) return;
    if (action === "linkBilling" && !await confirm({
      title: "Associate existing invoice",
      details: [...bookingLines(selectedJob)],
      will: ["Check the invoice's order Request ID and the saved amounts", "Keep the invoice's current Square state"],
      willNot: ["Send or publish the invoice"],
      confirmLabel: "Associate invoice",
    })) return;
    s.setBusy(true); s.setError("");
    try {
      const actions = { createBilling, linkBilling, reconcileBilling };
      const requestId = selectedJob.requestId;
      const receipt = await s.write(() => actions[action]({ requestId, ...(invoiceId ? { invoiceId } : {}) }));
      const persisted = await s.reload(requestId);
      if (!receipt.squareBilling?.checkedAt ||
          !hasPersistedActionReceipt(persisted, receipt, requestId, "squareBilling")) {
        throw new Error("The saved Square billing check could not be verified.");
      }
    } catch (error) {
      if (error.status === 401) {
        s.lock("Your session expired. Sign in again.");
        return;
      }
      const saved = await recoverSavedJob(() => s.reload(selectedJob.requestId),
        (job) => action === "createBilling" && hasRecoveredInvoice(job, selectedJob));
      if (!saved) s.setError(`${errorText(error)} Inspect saved invoice identifiers before retrying.`);
    } finally { s.setBusy(false); }
  }

  async function runCommunicationAction(payload, s) {
    if (!selectedJob) return null;
    s.setBusy(true); s.setError("");
    try {
      const requestId = selectedJob.requestId;
      const receipt = await s.write(() => recordCommunication({ requestId, ...payload }));
      const persisted = await s.reload(requestId);
      const latest = receipt.communications?.history?.at(-1);
      const matches = payload.operation === "resolve"
        ? hasCommunicationOutcome(persisted, payload.messageId, payload.deliveryStatus)
        : latest?.id && latest.status === "PENDING_EXTERNAL" && latest.kind === payload.kind &&
          latest.channel === payload.channel && latest.language === payload.language &&
          !selectedJob.communications?.history?.some((item) => item.id === latest.id);
      if (!matches || !hasPersistedActionReceipt(persisted, receipt, requestId, "communications")) {
        throw new Error("The saved communication outcome could not be verified.");
      }
      if (payload.operation === "approve") {
        const contactField = payload.channel === "EMAIL" ? "email" : "phone";
        const preview = messageFor(selectedJob, payload.kind, payload.language);
        const savedPreview = messageFor(persisted, payload.kind, payload.language);
        if (selectedJob[contactField] !== persisted[contactField] || preview.body !== savedPreview.body) {
          throw new Error("Booking details changed during approval. Review the pending handoff before sending.");
        }
      }
      return persisted;
    } catch (error) {
      const persisted = await recoverSavedJob(() => s.reload(selectedJob.requestId),
        (job) => payload.operation === "resolve" && hasCommunicationOutcome(job, payload.messageId, payload.deliveryStatus));
      if (persisted) return persisted;
      s.setError(`${errorText(error)} Reload and inspect communication history before retrying.`);
      if (error.status === 401) s.lock("Your session expired. Sign in again.");
      return null;
    } finally { s.setBusy(false); }
  }

  async function runTerminalAction(action, reasonCode, reasonNote, s) {
    if (!selectedJob) return null;
    const savedDraft = buildQuoteDraft(selectedJob);
    if (!selectedJob.terminalState?.pending && isDraftDirty(savedDraft, draft)) {
      s.setError("Save or discard your booking edits, then close this booking."); return null;
    }
    if (action === "correctTerminalReason" && await needsFreshFactor()) return null;
    s.setBusy(true); s.setError("");
    try {
      const actions = { markLost, cancelBooking, correctTerminalReason };
      const requestId = selectedJob.requestId;
      const receipt = await s.write(() => actions[action]({ requestId, reasonCode, reasonNote }));
      const updated = await s.reload(requestId);
      const target = action === "markLost" ? "LOST" : action === "cancelBooking" ? "CANCELLED" : selectedJob.status;
      if (updated.status !== target || updated.terminalState?.pending ||
          !hasPersistedActionReceipt(updated, receipt, requestId, "terminalState")) {
        throw new Error("The saved booking closure could not be verified.");
      }
      onClosed?.();
      s.setOutcome(action === "correctTerminalReason" ? `The recorded reason for ${selectedJob.customerName} is corrected.`
        : `${selectedJob.customerName} is ${action === "markLost" ? "marked lost" : "cancelled"}. Any refund and any message to them are still yours to do.`);
      return updated;
    } catch (error) {
      s.setError(`${error.message} Reload the booking and inspect its pending state, Sheets and calendars before retrying.`);
      if (error.status === 401) s.lock("Your session expired. Sign in again.");
      else { try { await s.reload(selectedJob.requestId); } catch { /* Preserve the original error. */ } }
      return null;
    } finally { s.setBusy(false); }
  }

  async function runConfirm(s) {
    if (selectedJob.status !== "DEPOSIT_SENT") return;
    const clashes = findConflicts({ ...selectedJob, preferredDate: draft.preferredDate, preferredTime: draft.preferredTime, estimatedTimeHours: draft.estimatedTimeHours }, jobs).filter((item) => item.level === "hard");
    const scheduleCheck = clashes.length ? `Overlaps ${clashes.map((item) => `${item.job.customerName} (${item.label})`).join(", ")}` : "No overlap with a confirmed booking";
    const payment = paymentStatus(selectedJob);
    if (!await confirm({
      title: "Confirm booking",
      question: "Have you manually verified customer acceptance, payment and schedule?",
      details: [...bookingLines(selectedJob), ["When", formatJobTime(draft.preferredDate, draft.preferredTime)], ["Schedule check", scheduleCheck, clashes.length ? "alert" : undefined], ["Deposit", formatCurrency(decimal(draft.depositAmount || 0))], ["Payment on record", payment.label, isDepositUnpaid(selectedJob) || payment.tone === "alert" ? "warn" : undefined]],
      will: ["Set the status to Confirmed", demo ? "Simulate the calendar change in memory" : "Create the Jobs calendar event and remove the lead event"],
      willNot: ["Verify payment with Square for you", "Message the customer"],
      confirmLabel: "Confirm booking",
    })) return;
    if (!approvedFormHolds(draft)) { s.setError(CHANGED); return; }
    s.setBusy(true);
    s.setError("");
    try {
      if (!await saveBooking(false, s)) return;
      const updatedJob = await s.write(() => confirmBooking({
        jobId: selectedJob.jobId,
        requestId: selectedJob.requestId,
      }));
      const confirmed = await s.reloadVerified(selectedJob.requestId, {
        status: "CONFIRMED", calendarEventId: updatedJob.calendarEventId,
      });
      s.setOutcome(confirmedMessage(confirmed, demo));
    } catch (error) {
      try {
        const persisted = await s.reload(selectedJob.requestId);
        if (hasConfirmedCalendarEvent(persisted)) {
          s.setError("");
          s.setOutcome(confirmedMessage(persisted, demo));
          return;
        }
      } catch { /* Keep the original action failure if readback is unavailable. */ }
      s.setError(errorText(error));
      if (error.status === 401) s.lock("Your session expired. Sign in again.");
    } finally {
      s.setBusy(false);
    }
  }

  async function runComplete(s) {
    if (selectedJob.status !== "CONFIRMED") return;
    if (!draft.actualDurationHours || Number(draft.actualDurationHours) <= 0) return s.setError("Enter the actual hours worked (more than 0) before completing.");
    const ahead = draft.preferredDate > torontoToday();
    const owing = paymentEvidence(selectedJob).balanceVerified || selectedJob.balanceCollected ? 0 : Number(selectedJob.balanceDue || 0);
    if (!await confirm({
      title: "Mark job done",
      question: "Verify job completion and outstanding payment separately.",
      details: [...bookingLines(selectedJob), ["Scheduled", formatJobTime(draft.preferredDate, draft.preferredTime) + (ahead ? ", still ahead" : ""), ahead ? "warn" : undefined], ["Actual duration", `${draft.actualDurationHours} h`], ["Balance still owed", owing ? formatCurrency(owing) : "None", owing ? "warn" : undefined]],
      will: ["Set the status to Done. It cannot be set back from here", "Update the calendar event's title and colour"],
      willNot: ["Reconcile or collect payment", "Message the customer"],
      confirmLabel: "Mark done",
    })) return;
    if (!approvedFormHolds(draft)) { s.setError(CHANGED); return; }
    s.setBusy(true);
    s.setError("");
    try {
      const saved = await saveBooking(false, s);
      if (!saved) return;
      const updatedJob = await s.write(() => completeJob({
        jobId: selectedJob.jobId,
        requestId: selectedJob.requestId,
        actualDurationHours: saved.actualDurationHours,
      }));
      const finished = await s.reloadVerified(selectedJob.requestId, {
        status: "DONE", actualDurationHours: updatedJob.actualDurationHours,
      });
      s.setOutcome(doneMessage(finished));
    } catch (error) {
      try {
        const persisted = await s.reloadVerified(selectedJob.requestId, {
          status: "DONE", actualDurationHours: Number(draft.actualDurationHours),
        });
        if (persisted.status === "DONE") {
          s.setError("");
          s.setOutcome(doneMessage(persisted));
          return;
        }
      } catch { /* Keep the original action failure if readback does not prove completion. */ }
      s.setError(errorText(error));
      if (error.status === 401) s.lock("Your session expired. Sign in again.");
    } finally {
      s.setBusy(false);
    }
  }


  const withJob = (step, run, blockedResult) => selectedJob ? exclusive(selectedJob.requestId, run, blockedResult, step) : Promise.resolve(blockedResult);
  return {
    isSaving,
    actionError,
    failedStep,
    setError: (message, step) => { setFailedStep(step); setActionError(message); },
    clearError: useCallback(() => setActionError(""), []),
    save: (confirmSave) => withJob("Saving", async (s) => {
      const collected = draft.balanceCollected && !selectedJob.balanceCollected;
      const saved = await saveBooking(confirmSave !== false, s);
      if (saved && collected) s.setOutcome(`${selectedJob.customerName} is paid up, on your word. Nothing is left to collect.`);
      return saved;
    }),
    sendDeposit: () => withJob("Recording the quote", runSendDeposit),
    verifyDeposit: (paymentId) => withJob("Checking the deposit", (s) => runVerifyDeposit(paymentId, s)),
    billing: (action, invoiceId) => withJob("The Square step", (s) => runBillingAction(action, invoiceId, s)),
    communication: (payload) => withJob("Recording the message", (s) => runCommunicationAction(payload, s), null),
    terminal: (action, reasonCode, reasonNote) => withJob("Closing the booking", (s) => runTerminalAction(action, reasonCode, reasonNote, s), null),
    confirmBooking: () => withJob("Confirming the booking", runConfirm),
    completeJob: () => withJob("Marking the job done", runComplete),
  };
}
