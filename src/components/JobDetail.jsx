import { decimal } from "../../contracts/scalars.js";
import { useEffect, useMemo, useState, useRef } from "react";
import { formatCurrency, formatDateTime, formatJobTime, isPastTorontoDate } from "../lib/formatters";
import { StatusPill } from "./StatusPill";
import { emailHref, phoneHref } from "../lib/contactLinks";
import { BillingPanel } from "./BillingPanel";
import { PaymentTimeline } from "./PaymentTimeline";
import { CommunicationPanel } from "./CommunicationPanel";
import { TerminalPanel } from "./TerminalPanel";
import { JourneyLine } from "./JourneyLine";
import { Field } from "./Field";
import { ActivityTimeline } from "./ActivityTimeline";
import { Icon } from "./icons";
import { RouteMap } from "./RouteMap";
import { DEPOT, driveKm, driveMinutes, minutesLabel, place } from "../lib/schedule";
import { PaymentLabel } from "./PaymentLabel";
import { conflictLevel, findConflicts, isDepositUnpaid, owesBalance } from "../lib/jobMetrics";
import { prefersCalm } from "../lib/screen";
import { isCalledOff } from "../lib/stages";
import { SectionTitle } from "./SectionTitle";

// A recorded quote still has to reach the customer; that is a message the operator sends by hand.
const needsQuoteMessage = (job) => job.status === "DEPOSIT_SENT" && isDepositUnpaid(job) && !(job.communications?.history || []).some((item) => item.kind === "QUOTE_DEPOSIT");

// One plain sentence for what to do next on the Billing tab, so the Square tools below can stay out of the way.
function billingNext(job) {
  if (!(job.quoteTotal > 0) || !(job.depositAmount > 0)) return "Record the quote total and deposit amount.";
  if (job.status === "NEW" || job.status === "QUOTE_SENT") return "Choose Record Quote and Deposit. Nothing is sent to the customer.";
  if (needsQuoteMessage(job)) return "No quote message is on record. Prepare one in Messages and send it yourself.";
  if (job.status === "DEPOSIT_SENT") return isDepositUnpaid(job) ? "Waiting on the deposit. Confirm the booking once you have checked the payment." : "The deposit is on record. Confirm the booking once acceptance and schedule are checked.";
  if (job.status === "CONFIRMED") return isDepositUnpaid(job) ? "The deposit is not on record as paid. Check it before the job." : "The deposit is on record. Collect the balance after the job, then mark it done.";
  if (job.status === "DONE") return job.balanceCollected ? "Nothing left to bill." : "Mark the balance as collected once it is paid.";
  return "Nothing left to bill.";
}

export const JOB_TABS = [["overview", "Overview"], ["schedule", "Schedule"], ["route", "Route"], ["billing", "Billing"], ["messages", "Messages"], ["activity", "Activity"]];

function humanizeKey(key) {
  const spaced = String(key).replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").trim().toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

const NEXT_STEP_HINT = {
  quote: "Record the quote and deposit you prepared. Nothing is sent to the customer.",
  confirm: "Confirm once acceptance, payment and schedule are checked.",
  done: "Mark done after the work, with the actual duration entered.",
};

// After a tab opens, brings the part the reader asked for into view. Waits two frames so the tab is on the page.
function afterPaint(run) {
  window.requestAnimationFrame(() => window.requestAnimationFrame(run));
}
const scrollHow = () => (prefersCalm() ? "instant" : "smooth");

// Moves the reader to the cancel / lost-lead form after the Overview tab opens.
function focusTerminalPanel() {
  window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
    const field = document.querySelector(".terminal-panel select, .terminal-panel textarea");
    if (!field) return;
    field.scrollIntoView({ block: "center", behavior: scrollHow() });
    field.focus({ preventScroll: true });
  }));
}

export function JobDetail({
  onBack,
  job,
  jobs = [],
  onOpenJob,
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
  tab,
  onTabChange,
  isFocused = false,
  onToggleFocus,
  saveState = "idle",
  shortcutsOn = false,
  actionError = "",
  isDirty = false,
  onDiscard,
  outcome = "",
}) {
  const [ownTab, setOwnTab] = useState("overview");
  const [activeAction, setActiveAction] = useState("");
  const currentTab = tab || ownTab;
  const showTab = onTabChange || setOwnTab;
  const [touched, setTouched] = useState({});
  const [requiredAction, setRequiredAction] = useState("");
  const [paymentId, setPaymentId] = useState("");
  // The balance checkbox is marked out after "Record balance", until it is ticked or another booking opens.
  const [pointBalance, setPointBalance] = useState(false);
  const panelRef = useRef(null);
  useEffect(() => { setTouched({}); setRequiredAction(""); setPaymentId(""); setPointBalance(false); }, [job.requestId]);

  function showConflicts() {
    showTab("schedule");
    // On a small screen the callout opens below the fold, so bring the tabs and the schedule up to it.
    afterPaint(() => {
      const callout = panelRef.current?.querySelector(".conflict-callout");
      if (!callout) return;
      const box = callout.getBoundingClientRect();
      if (box.top >= 0 && box.bottom <= window.innerHeight * 0.75) return;
      panelRef.current.querySelector(".tabs")?.scrollIntoView({ block: "start", behavior: scrollHow() });
    });
  }

  function recordBalance() {
    showTab("billing");
    setPointBalance(true);
    afterPaint(() => {
      const box = panelRef.current?.querySelector("#balance-collected");
      box?.focus({ preventScroll: true });
      box?.closest("label")?.scrollIntoView({ block: "center", behavior: scrollHow() });
    });
  }
  const pendingTerminal = Boolean(job.terminalState?.pending);
  const editsDisabled = isSaving || isReadOnly || pendingTerminal;
  const evidence = job.squareDepositEvidence;
  const savedPaymentId = evidence?.paymentId || "";
  const depositEvidenceStale = evidence?.expectedDepositCents !== Math.round(job.depositAmount * 100);
  const squareOutcome = evidence?.outcome
    ? depositEvidenceStale ? "Deposit changed — recheck required" : evidence.outcome.replaceAll("_", " ")
    : "Not checked";
  const quote = quoteDraft.quoteTotal === "" ? null : decimal(quoteDraft.quoteTotal);
  const deposit = quoteDraft.depositAmount === "" ? null : decimal(quoteDraft.depositAmount);
  const quoteError = requiredAction === "quote" && quote === null ? "Enter the quote total." : quote !== null && (!Number.isFinite(quote) || quote < 0) ? "Enter a nonnegative CAD quote with up to two decimal places." : "";
  const depositError = requiredAction === "quote" && deposit === null ? "Enter the deposit amount." : deposit !== null && (!Number.isFinite(deposit) || deposit < 0)
    ? "Enter a nonnegative CAD deposit with up to two decimal places."
    : deposit !== null && quote !== null && deposit > quote ? "Deposit cannot exceed the quote." : "";
  const actualError = quoteDraft.actualDurationHours === ""
    ? (requiredAction === "done" ? "Enter actual duration before marking done." : "")
    : Number(quoteDraft.actualDurationHours) <= 0 ? "Actual duration must be greater than zero." : "";
  const estimateError = quoteDraft.estimatedTimeHours !== "" && Number(quoteDraft.estimatedTimeHours) <= 0 ? "Estimated duration must be greater than zero." : "";
  const pastDate = isPastTorontoDate(quoteDraft.preferredDate);
  // Conflicts follow the schedule as it is typed, not only as it was last saved.
  const conflicts = useMemo(() => findConflicts(
    { ...job, preferredDate: quoteDraft.preferredDate, preferredTime: quoteDraft.preferredTime, estimatedTimeHours: quoteDraft.estimatedTimeHours },
    jobs,
  ), [job, jobs, quoteDraft.preferredDate, quoteDraft.preferredTime, quoteDraft.estimatedTimeHours]);
  const conflictTone = conflictLevel(conflicts);
  const accessSummary = [
    job.elevatorAtPickup ? "Elevator at pickup" : "No pickup elevator",
    job.elevatorAtDropoff ? "Elevator at dropoff" : "No dropoff elevator",
    job.stairsInvolved ? "Stairs involved" : "No stairs",
  ];

  const closed = isCalledOff(job.status);
  const nextAction = { NEW: "quote", DEPOSIT_SENT: "confirm", CONFIRMED: "done" }[job.status];
  // Say why lifecycle actions are unavailable instead of leaving them silently disabled.
  const lockHint = isReadOnly ? "Read-only: changes are turned off in this view."
    : pendingTerminal ? "A lost or cancelled change is waiting to finish. Retry it from the Overview tab."
    : closed ? "This booking is closed. Its status can no longer change."
    : job.status === "NEW" ? "Record the quote to confirm the booking. Only confirmed jobs can be marked done."
    : job.status === "DEPOSIT_SENT" ? "Confirm the booking first. Then it can be marked done."
    : "";
  const pendingMessage = (job.communications?.history || []).some((item) => item.status === "PENDING_EXTERNAL");

  function run(name, handler) {
    const needsTerms = name === "quote" && (quote === null || deposit === null);
    const needsHours = name === "done" && !Number(quoteDraft.actualDurationHours);
    if (needsTerms || (quote !== null && quoteError) || (deposit !== null && depositError) || needsHours || (quoteDraft.actualDurationHours !== "" && actualError) || estimateError) {
      setTouched({ quote: true, deposit: true });
      showTab(needsTerms || quoteError || depositError ? "billing" : "schedule");
      window.requestAnimationFrame(() => {
        // Centre the whole field, so its label and message are readable above the save bar.
        const field = document.querySelector('input[aria-invalid="true"]:not(:disabled)');
        field?.focus({ preventScroll: true });
        field?.closest("label")?.scrollIntoView({ block: "center", behavior: "instant" });
      });
      return;
    }
    setActiveAction(name);
    handler();
  }

  // When the booking moves on a step, bring its name, new stage and next action back into view.
  const headRef = useRef(null);
  const lastStatus = useRef(job.status);
  useEffect(() => {
    if (lastStatus.current === job.status) return undefined;
    lastStatus.current = job.status;
    // After focus has gone back to the field that was used, which would otherwise pull the page down again.
    const timer = window.setTimeout(() => {
      if (headRef.current?.getBoundingClientRect().top < 0) headRef.current.scrollIntoView({ block: "start", behavior: "instant" });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [job.status]);

  const actions = {
    quote: {
      label: "Record Quote and Deposit",
      disabled: editsDisabled || job.status !== "NEW",
      onClick: () => {
        setRequiredAction("quote");
        setTouched({ quote: true, deposit: true });
        if (quoteDraft.quoteTotal === "" || quoteDraft.depositAmount === "") showTab("billing");
        run("quote", onSendDeposit);
      },
    },
    confirm: { label: "Mark Confirmed", disabled: editsDisabled || job.status !== "DEPOSIT_SENT", onClick: () => run("confirm", onConfirm) },
    done: {
      label: "Mark Done",
      disabled: editsDisabled || job.status !== "CONFIRMED",
      onClick: () => {
        setRequiredAction("done");
        if (!(Number(quoteDraft.actualDurationHours) > 0)) showTab("schedule");
        run("done", onComplete);
      },
    },
    save: {
      label: owesBalance(job) && quoteDraft.balanceCollected ? "Record balance" : "Save booking edits",
      disabled: editsDisabled || !["NEW", "DEPOSIT_SENT", "CONFIRMED", "DONE"].includes(job.status),
      onClick: () => run("save", onSave),
    },
  };

  const unsaved = isDirty && !editsDisabled && Boolean(onDiscard);
  const barState = saveState !== "idle" ? saveState : outcome ? "success" : unsaved ? "dirty" : "idle";

  // While a new booking's quote is being typed, the button that records it stays in reach, and Enter means the same thing.
  const quoteInHand = job.status === "NEW" && currentTab === "billing" && isDirty;
  const enterRecords = (event) => {
    if (event.key !== "Enter" || job.status !== "NEW" || editsDisabled) return;
    event.preventDefault();
    actions.quote.onClick();
  };

  // The bar stays out of the way until there is an edit, a result or a lock. Phones also keep the next step in it.
  const saveInPlay = unsaved || (activeAction === "save" && saveState !== "idle");
  const collectNext = !nextAction && owesBalance(job) && !quoteDraft.balanceCollected;
  const hasNextBelow = !quoteInHand && (Boolean(nextAction) || collectNext);
  // "wide" is quiet on a desk but still holds the next step on a phone.
  const barQuiet = barState === "idle" && !quoteInHand && !(isReadOnly || pendingTerminal) ? (hasNextBelow ? "wide" : "all") : undefined;

  function actionButton(name, className) {
    const { label, disabled, onClick } = actions[name];
    const state = activeAction === name && saveState !== "idle" ? saveState : "ready";
    return (
      <button key={name} className={`button ${className}`} type="button" data-state={state} onClick={onClick} disabled={disabled}>
        {state === "saving" ? "Saving…" : state === "success" ? "Saved and verified" : state === "error" ? "Not saved" : label}
      </button>
    );
  }

  function handleTabKeys(event) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const index = JOB_TABS.findIndex(([key]) => key === currentTab);
    const [next] = JOB_TABS[(index + step + JOB_TABS.length) % JOB_TABS.length];
    showTab(next);
    event.currentTarget.querySelector(`#tab-${next}`)?.focus();
  }

  const panel = (key) => ({ role: "tabpanel", id: `panel-${key}`, "aria-labelledby": `tab-${key}`, hidden: currentTab !== key, className: `tab-panel tab-panel--${key}` });

  return (
    <section className="detail-panel" ref={panelRef} data-save={saveState} aria-label="Selected booking">
      <div className="detail-panel__header" ref={headRef}>
        <div className="detail-panel__who">
          {onBack ? <button type="button" className="back-to-queue" onClick={onBack}><Icon name="arrowLeft" size={16} /> Bookings</button> : null}
          <h2 tabIndex={-1}>{job.customerName}</h2>
          <div className="detail-panel__header-meta">
            <span className="detail-panel__job-id">{job.jobId}</span>
            <StatusPill status={job.status} />
          </div>
        </div>
        <div className="detail-panel__next">
          {nextAction ? actionButton(nextAction, quoteInHand ? "button--secondary" : "button--primary has-twin") : owesBalance(job) ? (
            <button type="button" className="button button--primary has-twin" data-nav="tab" onClick={recordBalance}>Record balance…</button>
          ) : <p className={`detail-panel__settled${job.status === "DONE" ? " is-done" : ""}`}>{job.status === "DONE" ? <><Icon name="check" size={18} /> {job.balanceCollected ? "Job complete, nothing left to collect" : "Job complete"}</> : "No further action"}</p>}
          {onToggleFocus ? (
            <button type="button" className="icon-button button--focus" onClick={onToggleFocus} aria-pressed={isFocused} data-tip={isFocused ? "Exit focus mode" : "Focus mode"} data-key={shortcutsOn ? "F" : undefined}>
              <Icon name={isFocused ? "unfocus" : "focus"} />
              <span className="visually-hidden">{isFocused ? "Exit focus mode" : "Focus mode"}</span>
            </button>
          ) : null}
          {nextAction ? <p className="detail-panel__next-hint">{NEXT_STEP_HINT[nextAction]}</p> : owesBalance(job) ? <p className="detail-panel__next-hint">Collect the balance, then record it under Billing.</p> : null}
        </div>
      </div>
      <JourneyLine job={job} />

      {pendingTerminal ? (
        <div className="detail-panel__alert">
          <span>{job.terminalState.pending.target === "LOST" ? "Marking this lead lost" : "Cancelling this booking"} has not finished. Other changes are paused.</span>
          <button type="button" className="button button--ghost" onClick={() => { showTab("overview"); focusTerminalPanel(); }}>Review in Overview</button>
        </div>
      ) : null}

      <div className="job-facts">
        <div className="job-fact">
          <span>Scheduled</span>
          <h3>{formatJobTime(job.preferredDate, job.preferredTime)}</h3>
          {conflictTone ? <button type="button" data-nav="tab" className={`conflict-flag conflict-flag--${conflictTone}`} onClick={showConflicts}><Icon name="alert" size={14} />{conflictTone === "hard" ? "Time conflict" : "Overlaps another request"}. See Schedule</button> : null}
        </div>
        <div className="job-fact">
          <span>Service</span>
          <strong className="detail-panel__service">{job.serviceType}</strong>
        </div>
        <div className="job-fact job-fact--route">
          <span>Route</span>
          <p className="detail-panel__route">
            {job.pickupAddress}
            {job.dropoffAddress ? ` → ${job.dropoffAddress}` : ""}
          </p>
        </div>
        <div className="job-fact">
          <span>Payment</span>
          <PaymentLabel as="strong" job={job} />
          <dl>
            <div><dt>Quote</dt><dd>{formatCurrency(job.quoteTotal)}</dd></div>
            <div><dt>{closed ? "Recorded balance" : "Balance"}</dt><dd>{formatCurrency(job.balanceDue)}</dd></div>
          </dl>
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="Booking sections" onKeyDown={handleTabKeys}>
        {JOB_TABS.map(([key, name], index) => (
          <button key={key} type="button" role="tab" id={`tab-${key}`} aria-controls={`panel-${key}`} aria-selected={currentTab === key} tabIndex={currentTab === key ? 0 : -1}
            className="tab" onClick={() => showTab(key)} data-key={shortcutsOn ? String(index + 1) : undefined}>
            {name}
            {key === "map" ? <em>Soon</em> : null}
            {(key === "messages" && pendingMessage) || (key === "overview" && pendingTerminal) ? <i className="tab__flag" aria-label="needs attention" role="img" /> : null}
          </button>
        ))}
      </div>

      <div {...panel("overview")}>
        <article className="detail-section">
          <SectionTitle title="Customer" />
          <div className="detail-meta-grid">
            <div className="detail-field detail-field--card"><span>Phone</span><strong>{phoneHref(job.phone) ? <a href={phoneHref(job.phone)}>{job.phone}</a> : job.phone || "Not set"}</strong></div>
            <div className="detail-field detail-field--card"><span>Email</span><strong>{emailHref(job.email) ? <a href={emailHref(job.email)}>{job.email}</a> : job.email || "Not set"}</strong></div>
            <Field label="Submitted" value={formatDateTime(job.submittedAt)} className="detail-field--card" />
            <Field label="Deposit (operator marked)" value={job.depositPaid ? "Marked paid" : "Not marked paid"} className="detail-field--card" />
          </div>
          <div className="flag-list flag-list--compact">
            {accessSummary.map((item) => <span key={item}>{item}</span>)}
          </div>
        </article>

        <article className="detail-section">
          <SectionTitle title="Scope and Notes" />
          <div className="flag-list">
            {job.riskFlags?.length ? job.riskFlags.map((flag) => <span key={flag}>{flag}</span>) : <span>No special risks flagged</span>}
          </div>
          <div className="detail-notes-grid">
            <Field label="Customer Notes" value={job.additionalNotes} className="detail-field--card detail-field--note" />
            <label>Operator Notes
              <textarea value={quoteDraft.operatorNotes} onChange={(event) => onQuoteChange("operatorNotes", event.target.value)} maxLength={5000} rows={4} disabled={editsDisabled} />
            </label>
          </div>
          <div className="service-detail-grid">
            <Field label="Request ID" value={job.requestId} className="detail-field--card detail-field--id" />
            <Field label="Helpers" value={job.helpersNeeded} className="detail-field--card" />
            <Field label="Pickup" value={job.pickupAddress} className="detail-field--card" />
            <Field label="Dropoff" value={job.dropoffAddress || "Pickup only"} className="detail-field--card" />
            {Object.entries(job.serviceDetails || {}).map(([key, value]) => (
              <Field key={key} label={humanizeKey(key)} value={String(value)} className="detail-field--card" />
            ))}
          </div>
        </article>

        {/* Closing work that will not go ahead sits last, under everything about the booking. */}
        <TerminalPanel key={`terminal-${job.requestId}`} job={job} isSaving={isSaving} isReadOnly={isReadOnly} onAction={onTerminalAction} isDirty={isDirty} onDiscard={onDiscard} />
      </div>

      <div {...panel("schedule")}>
        <article className="detail-section">
          <SectionTitle title="Booking schedule">Toronto time. Changes apply when saved.</SectionTitle>
          {conflicts.length ? (
            <div className={`conflict-callout conflict-callout--${conflictTone}`} role="status">
              <p><Icon name="alert" size={16} /><strong>{conflictTone === "hard" ? "This time is already taken." : "Another request wants this time."}</strong> {conflictTone === "hard" ? "A confirmed booking overlaps it." : "Nothing is confirmed there yet."}</p>
              <ul>
                {conflicts.map(({ job: other, level, label }) => (
                  <li key={other.requestId}>
                    <span><strong>{other.customerName}</strong> · {level === "hard" ? "confirmed" : "requested"} · overlap {label}</span>
                    {onOpenJob ? <button type="button" data-nav="job" className="button button--ghost" onClick={() => onOpenJob(other.requestId)}>Open {other.customerName}</button> : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="quote-grid">
            <label>Proposed booking date
              <input type="date" required value={quoteDraft.preferredDate} onChange={(e) => onQuoteChange("preferredDate", e.target.value)} disabled={editsDisabled} />
              {pastDate && <span className="field-warning">This date is in the past in Toronto. You can still save it.</span>}
            </label>
            <label>Proposed booking time
              <input type="time" required value={quoteDraft.preferredTime} onChange={(e) => onQuoteChange("preferredTime", e.target.value)} disabled={editsDisabled} />
            </label>
            <label>Estimated duration (hours)
              <input type="number" min="0.01" max="24" step="any" aria-invalid={Boolean(estimateError)} value={quoteDraft.estimatedTimeHours} onChange={(e) => onQuoteChange("estimatedTimeHours", e.target.value)} disabled={editsDisabled || job.status === "DONE"} />
              {estimateError && <span className="field-error" role="alert">{estimateError}</span>}
            </label>
            <label>Actual duration (hours)
              <input type="number" min="0.01" max="1000" step="any" aria-invalid={Boolean(actualError)} value={quoteDraft.actualDurationHours} onChange={(e) => onQuoteChange("actualDurationHours", e.target.value)} disabled={editsDisabled} />
              {actualError && <span className="field-error">{actualError}</span>}
            </label>
          </div>
        </article>
      </div>

      <div {...panel("route")}>
        <RoutePanel job={job} />
      </div>

      <div {...panel("billing")}>
        <p className="billing-next" role="status"><span className="billing-next__tag">Next billing step</span> {billingNext(job)}
          {needsQuoteMessage(job) ? <button type="button" className="button button--ghost" data-nav="tab" onClick={() => showTab("messages")}>Open Messages</button> : null}</p>
        <PaymentTimeline job={job} />
        <article className="detail-section detail-section--quote">
          <SectionTitle title="Quote and Deposit">Record details prepared outside the dashboard.</SectionTitle>
          <div className="quote-grid">
            <label>
              Quote Total (CAD)
              <input type="number" step="0.01" inputMode="decimal" value={quoteDraft.quoteTotal} onKeyDown={enterRecords}
                onChange={(event) => onQuoteChange("quoteTotal", event.target.value)}
                onBlur={() => setTouched((current) => ({ ...current, quote: true }))}
                aria-invalid={Boolean(touched.quote && quoteError)} disabled={editsDisabled || Boolean(job.squareBilling?.intent)} placeholder="" />
              {touched.quote && quoteError && <span className="field-error" role="alert">{quoteError}</span>}
            </label>
            <label>
              Deposit Amount (CAD)
              <input type="number" step="0.01" inputMode="decimal" value={quoteDraft.depositAmount} onKeyDown={enterRecords}
                onChange={(event) => onQuoteChange("depositAmount", event.target.value)}
                onBlur={() => setTouched((current) => ({ ...current, deposit: true }))}
                aria-invalid={Boolean(touched.deposit && depositError)} disabled={editsDisabled || Boolean(job.squareBilling?.intent)} placeholder="" />
              {touched.deposit && depositError && <span className="field-error" role="alert">{depositError}</span>}
            </label>
            <label>
              Balance Due
              <input type="number" step="0.01" inputMode="decimal" value={quoteDraft.balanceDue} readOnly aria-label="Calculated balance due" disabled={editsDisabled} placeholder="" />
            </label>
            <label className="quote-grid__wide">
              Deposit Link
              <input type="url" value={quoteDraft.depositLink} onChange={(event) => onQuoteChange("depositLink", event.target.value)} disabled={editsDisabled} placeholder="https://square.link/..." />
            </label>
            <label className="quote-grid__wide quote-grid__check" data-point={pointBalance && !quoteDraft.balanceCollected && job.status === "DONE" || undefined}>
              <input type="checkbox" id="balance-collected" checked={quoteDraft.balanceCollected} onChange={(e) => onQuoteChange("balanceCollected", e.target.checked)} disabled={editsDisabled || job.status !== "DONE"} />
              <span>Balance collected (operator-verified; not Square verified){job.status !== "DONE" ? <em className="field-hint">Available once the job is marked done.</em> : null}</span>
            </label>
          </div>
        </article>

        <details className="sandbox-tools" open={Boolean(savedPaymentId) || Boolean(job.squareBilling?.intent) || job.status !== "NEW"}>
          <summary>Square Sandbox tools <span>Legacy deposit lookup and invoice billing</span></summary>
        <details className="detail-section detail-section--legacy" open={Boolean(savedPaymentId)}>
          <summary><h3>Square Sandbox deposit check</h3><span>Legacy single-payment lookup</span></summary>
          <div className="quote-summary">
            <Field label="Square Sandbox deposit (as of last check)" value={squareOutcome} className="detail-field--card" />
            <Field label="Square checked at" value={formatDateTime(evidence?.checkedAt)} className="detail-field--card" />
            <Field label="Square payment ID" value={savedPaymentId} className="detail-field--card detail-field--id" />
          </div>
          <p>Checks one Sandbox card payment against the saved deposit and Request ID. Save deposit edits first. This legacy lookup is separate from invoice billing and operator attestations. Once invoice billing starts, use Reconcile Square payments below. Recheck standalone payments to detect later changes or refunds.</p>
          <label>Square Sandbox payment ID
            <input type="text" value={savedPaymentId || paymentId} onChange={(event) => setPaymentId(event.target.value)} maxLength={128} disabled={isSaving || isReadOnly || pendingTerminal || Boolean(savedPaymentId) || Boolean(job.squareBilling?.intent)} />
          </label>
          <div className="quote-actions">
            <button className="button button--secondary" type="button" onClick={() => onVerifyDeposit((savedPaymentId || paymentId).trim())} disabled={isSaving || isReadOnly || (pendingTerminal && !savedPaymentId) || Boolean(job.squareBilling?.intent) || (!["DEPOSIT_SENT", "CONFIRMED", "DONE"].includes(job.status) && !(isCalledOff(job.status) && Boolean(savedPaymentId))) || !(job.depositAmount > 0) || !/^[A-Za-z0-9_-]{1,128}$/.test((savedPaymentId || paymentId).trim())}>
              Check Square Sandbox deposit
            </button>
          </div>
        </details>
        <BillingPanel key={job.requestId} job={job} isSaving={isSaving} isReadOnly={isReadOnly} onAction={onBillingAction} />
        </details>
      </div>

      <div {...panel("messages")}>
        <CommunicationPanel key={`communication-${job.requestId}`} job={job} isSaving={isSaving} isReadOnly={isReadOnly} onAction={onCommunicationAction} />
      </div>

      <div {...panel("activity")}>
        <ActivityTimeline job={job} onTab={showTab} />
      </div>

      <div className="action-bar" data-quiet={barQuiet}>
        <p className={`action-bar__state action-bar__state--${barState}`} data-lock={isReadOnly || pendingTerminal || closed || undefined} role="status">
          {outcome && saveState !== "saving" && saveState !== "error" ? <span className="notice__text"><Icon name="check" size={16} />{outcome}</span> : saveState === "saving" ? "Saving…" : saveState === "success" ? "Saved and verified" : saveState === "error" ? `Not saved${actionError ? `: ${actionError}` : ". See the message at the top."}` : unsaved ? "Unsaved changes" : lockHint}
        </p>
        {unsaved ? <button type="button" className="button button--ghost" onClick={onDiscard} disabled={isSaving}>Discard</button> : null}
        {actionButton("save", `${owesBalance(job) && quoteDraft.balanceCollected ? "button--primary" : "button--secondary"}${saveInPlay ? "" : " action-bar__idle-save"}`)}
        {quoteInHand ? actionButton("quote", "button--primary") : null}
        {/* The same next step as at the top, within thumb's reach. */}
        {hasNextBelow && nextAction ? actionButton(nextAction, "button--primary action-bar__next") : null}
        {hasNextBelow && collectNext ? <button type="button" className="button button--primary action-bar__next" data-nav="tab" onClick={recordBalance}>Record balance…</button> : null}
      </div>
    </section>
  );
}

// Route tab: the pickup-to-dropoff drive as a monochrome map. Distances and times are demo estimates until a routing
// provider is connected; nothing here is saved or sent.
function RoutePanel({ job }) {
  const from = place(job.pickupAddress);
  const hasDrop = Boolean(job.dropoffAddress);
  const to = hasDrop ? place(job.dropoffAddress) : null;
  const stops = [{ id: "a", kind: "pickup", n: "A", tag: "Pickup", ...from }, ...(to ? [{ id: "b", kind: "dropoff", n: "B", tag: "Dropoff", ...to }] : [])];
  const move = to ? driveMinutes(from, to) : 0;
  const km = to ? driveKm(from, to) : 0;
  const approach = driveMinutes(DEPOT, from);
  return (
    <article className="detail-section route-panel">
      <SectionTitle title="Route">Best driving route, pickup to dropoff.</SectionTitle>
      <p className="route-note"><span className="demo-flag">Estimates only</span> The map, drive time and distance are estimates from sample coordinates.</p>
      <RouteMap stops={stops} path={to ? [from, to] : [from]} label={hasDrop ? `Route from ${job.pickupAddress} to ${job.dropoffAddress}` : `Pickup at ${job.pickupAddress}`} />
      <dl className="route-facts">
        <div><dt>Drive, pickup to dropoff</dt><dd>{hasDrop ? minutesLabel(move) : "Pickup only"}</dd></div>
        <div><dt>Distance</dt><dd>{hasDrop ? `${km} km` : "Not applicable"}</dd></div>
        <div><dt>Depot to pickup</dt><dd>{minutesLabel(approach)}</dd></div>
      </dl>
      <ol className="route-stops">
        <li><span className="route-stops__pin route-stops__pin--a">A</span><span><strong>Pickup</strong>{job.pickupAddress}</span></li>
        {hasDrop ? <li><span className="route-stops__pin route-stops__pin--b">B</span><span><strong>Dropoff</strong>{job.dropoffAddress}</span></li> : null}
      </ol>
    </article>
  );
}
