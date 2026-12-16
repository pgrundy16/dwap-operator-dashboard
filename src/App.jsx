import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  completeJob,
  confirmBooking,
  fetchJobs,
  getSession,
  login,
  logout,
  sendDeposit,
  verifyDeposit,
  createBilling,
  linkBilling,
  reconcileBilling,
  recordCommunication,
  markLost,
  cancelBooking,
  correctTerminalReason,
  updateBooking,
} from "./lib/api";
import { LoginGate } from "./components/LoginGate";
import { StatCard } from "./components/StatCard";
import { JobCard } from "./components/JobCard";
import { JobDetail, JOB_TABS } from "./components/JobDetail";
import { AppHeader } from "./components/AppHeader";
import { AnimatedNumber } from "./components/AnimatedNumber";
import { Icon } from "./components/icons";
import { useSaveFeedback } from "./components/useSaveFeedback";
import { messageFor } from "./components/CommunicationPanel";
import { formatCurrency } from "./lib/formatters";
import { demoJobs } from "./lib/demoJobs";
import { calculateJobMetrics, calculateTodayMetrics } from "./lib/jobMetrics";
import {
  hasCommunicationOutcome,
  hasConfirmedCalendarEvent,
  hasPersistedActionReceipt,
  hasRecoveredInvoice,
  matchesExpectedFields,
  recoverSavedJob,
  selectBooking,
} from "./lib/actionRecovery";

const isDemoMode = new URLSearchParams(window.location.search).get("demo") === "1";

function buildQuoteDraft(job) {
  const quoteTotal = job?.quoteTotal ?? "";
  const depositAmount = job?.depositAmount ?? "";
  return {
    quoteTotal,
    depositAmount,
    balanceDue: quoteTotal === "" ? "" : Math.max(Number(quoteTotal) - Number(depositAmount || 0), 0),
    depositLink: job?.depositLink ?? "",
    preferredDate: job?.preferredDate ?? "",
    preferredTime: job?.preferredTime ?? "",
    estimatedTimeHours: job?.estimatedTimeHours ?? "",
    operatorNotes: job?.operatorNotes ?? "",
    actualDurationHours: job?.actualDurationHours ?? "",
    balanceCollected: job?.balanceCollected === true,
  };
}

export default function App() {
  const [isUnlocked, setIsUnlocked] = useState(isDemoMode);
  const [sessionExpiresAt, setSessionExpiresAt] = useState(null);
  const [isCheckingSession, setIsCheckingSession] = useState(!isDemoMode);
  const [loginError, setLoginError] = useState("");
  const [jobs, setJobs] = useState([]);
  const [selectedRequestId, setSelectedRequestId] = useState("");
  const [quoteDraft, setQuoteDraft] = useState(buildQuoteDraft(null));
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [dataError, setDataError] = useState("");
  const [actionError, setActionError] = useState("");
  const [malformedCount, setMalformedCount] = useState(0);
  const [identityIssueCount, setIdentityIssueCount] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [statusFilter, setStatusFilter] = useState("active");
  // View-only state. It never feeds a request.
  const [activeTab, setActiveTab] = useState("overview");
  const [isFocused, setIsFocused] = useState(false);
  const [search, setSearch] = useState("");
  const [shortcutsOn, setShortcutsOn] = useState(true);
  const searchRef = useRef(null);

  const lockDashboard = useCallback((message = "") => {
    setIsUnlocked(false);
    setSessionExpiresAt(null);
    setJobs([]);
    setSelectedRequestId("");
    setQuoteDraft(buildQuoteDraft(null));
    setDataError("");
    setActionError("");
    setLoginError(message);
  }, []);

  useEffect(() => {
    if (isDemoMode) return undefined;
    let active = true;
    getSession()
      .then((session) => {
        if (!active) return;
        const saved = window.history.state?.dwapSelection;
        if (session.authenticated && saved && saved.expiresAt === session.expiresAt) {
          setSelectedRequestId(saved.requestId);
          setStatusFilter(saved.filter);
        }
        setIsUnlocked(session.authenticated);
        setSessionExpiresAt(session.expiresAt);
      })
      .catch((error) => {
        if (active) setLoginError(error.message);
      })
      .finally(() => {
        if (active) setIsCheckingSession(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!isUnlocked || !sessionExpiresAt) return undefined;
    const expiresInMs = sessionExpiresAt * 1000 - Date.now();
    if (expiresInMs <= 0) {
      lockDashboard("Your session expired. Sign in again.");
      return undefined;
    }

    const timer = window.setTimeout(
      () => lockDashboard("Your session expired. Sign in again."),
      expiresInMs,
    );
    function checkExpiryOnReturn() {
      if (Date.now() >= sessionExpiresAt * 1000) {
        lockDashboard("Your session expired. Sign in again.");
      }
    }
    document.addEventListener("visibilitychange", checkExpiryOnReturn);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", checkExpiryOnReturn);
    };
  }, [isUnlocked, sessionExpiresAt, lockDashboard]);

  useEffect(() => {
    if (!isUnlocked) return;
    let isMounted = true;

    async function loadJobs() {
      setIsLoading(true);
      setDataError("");
      try {
        const result = isDemoMode ? { jobs: demoJobs, rejectedCount: 0, identityIssueCount: 0 } : await fetchJobs();
        if (!isMounted) return;
        setJobs(result.jobs);
        setMalformedCount(result.rejectedCount);
        setIdentityIssueCount(result.identityIssueCount);
        setSelectedRequestId((current) =>
          selectBooking(result.jobs, current)?.requestId || "",
        );
      } catch (error) {
        if (!isMounted) return;
        setDataError(error.message);
        if (error.status === 401) lockDashboard("Your session expired. Sign in again.");
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadJobs();

    return () => {
      isMounted = false;
    };
  }, [isUnlocked, lockDashboard, reloadKey]);

  const filteredJobs = useMemo(() => jobs.filter(job => statusFilter === "all" ||
    (statusFilter === "closed" ? ["LOST", "CANCELLED", "DONE"].includes(job.status) : !["LOST", "CANCELLED", "DONE"].includes(job.status))), [jobs, statusFilter]);
  const selectedJob = useMemo(
    () => selectBooking(filteredJobs, selectedRequestId),
    [filteredJobs, selectedRequestId],
  );

  useEffect(() => {
    setQuoteDraft(buildQuoteDraft(selectedJob));
  }, [selectedJob]);

  // Keep the selection across reloads within this tab and session only.
  useEffect(() => {
    if (isDemoMode || isCheckingSession) return;
    const dwapSelection = isUnlocked && selectedJob
      ? { requestId: selectedJob.requestId, filter: statusFilter, expiresAt: sessionExpiresAt }
      : null;
    window.history.replaceState({ ...window.history.state, dwapSelection }, "");
  }, [isCheckingSession, isUnlocked, selectedJob, sessionExpiresAt, statusFilter]);

  const stats = useMemo(() => calculateJobMetrics(jobs), [jobs]);

  const todayStats = calculateTodayMetrics(jobs);

  async function handleUnlock(input) {
    setLoginError("");
    try {
      const session = await login(input);
      setIsUnlocked(true);
      setSessionExpiresAt(session.expiresAt);
    } catch (error) {
      setLoginError(error.message);
    }
  }

  async function handleLogout() {
    try {
      await logout();
      lockDashboard();
    } catch (error) {
      setActionError(error.message);
    }
  }

  async function reloadJob(requestId) {
    const result = await fetchJobs();
    setJobs(result.jobs);
    setMalformedCount(result.rejectedCount);
    setIdentityIssueCount(result.identityIssueCount);
    const persisted = result.jobs.find((job) => job.requestId === requestId);
    if (!persisted) throw new Error("The update was sent, but the booking could not be found after reloading. Refresh and check its saved state.");
    setSelectedRequestId(persisted.requestId);
    return persisted;
  }

  async function reloadAndVerifyJob(requestId, expectedFields) {
    const persisted = await reloadJob(requestId);
    if (!matchesExpectedFields(persisted, expectedFields)) {
      const field = Object.keys(expectedFields).find((key) => (persisted[key] ?? null) !== (expectedFields[key] ?? null));
      throw new Error(`The update was sent, but the saved ${field || "state"} could not be verified. Refresh and reconcile before retrying.`);
    }
    return persisted;
  }

  function actionErrorMessage(error, fallback = "The result could not be verified. Refresh and inspect the saved booking before retrying.") {
    return typeof error?.message === "string" && error.message.trim() ? error.message : fallback;
  }

  function handleQuoteChange(key, value) {
    setQuoteDraft((current) => {
      const next = { ...current, [key]: value };
      if (key === "quoteTotal" || key === "depositAmount") {
        next.balanceDue = next.quoteTotal === "" ? "" : Math.max(Number(next.quoteTotal) - Number(next.depositAmount || 0), 0);
      }
      return next;
    });
  }

  async function handleSave(confirmSave = true) {
    if (isDemoMode || !selectedJob) return;
    const quoteTotal = quoteDraft.quoteTotal === "" ? null : Number(quoteDraft.quoteTotal);
    const depositAmount = quoteDraft.depositAmount === "" ? null : Number(quoteDraft.depositAmount);
    const actualDurationHours = quoteDraft.actualDurationHours === "" ? null : Number(quoteDraft.actualDurationHours);
    const estimatedTimeHours = quoteDraft.estimatedTimeHours === "" ? undefined : Number(quoteDraft.estimatedTimeHours);
    if (estimatedTimeHours !== undefined && (!Number.isFinite(estimatedTimeHours) || estimatedTimeHours <= 0 || estimatedTimeHours > 24)) {
      setActionError("Estimated duration must be greater than zero and no more than 24 hours."); return;
    }
    if (actualDurationHours !== null && actualDurationHours <= 0) { setActionError("Actual duration must be greater than zero."); return; }
    if ([quoteTotal, depositAmount, actualDurationHours].some((value) => value !== null && (!Number.isFinite(value) || value < 0))) {
      setActionError("Amounts and duration must be valid nonnegative numbers."); return;
    }
    if (quoteTotal !== null && quoteTotal > 100_000_000 || depositAmount !== null && depositAmount > 100_000_000 || actualDurationHours !== null && actualDurationHours > 1000) {
      setActionError("Amounts or duration exceed the allowed limit."); return;
    }
    if (!quoteDraft.preferredDate || !quoteDraft.preferredTime || !/^\d{4}-\d{2}-\d{2}$/.test(quoteDraft.preferredDate) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(quoteDraft.preferredTime)) {
      setActionError("Enter a valid proposed date and time."); return;
    }
    if (quoteTotal === null && depositAmount !== null) {
      setActionError("A quote is required before recording a deposit."); return;
    }
    if (quoteTotal !== null && depositAmount !== null && depositAmount > quoteTotal) {
      setActionError("Deposit cannot exceed the quote."); return;
    }
    const payload = {
      jobId: selectedJob.jobId, requestId: selectedJob.requestId,
      preferredDate: quoteDraft.preferredDate, preferredTime: quoteDraft.preferredTime,
      ...(estimatedTimeHours !== undefined ? { estimatedTimeHours } : {}),
      quoteTotal, depositAmount, actualDurationHours,
      operatorNotes: quoteDraft.operatorNotes,
      balanceCollected: quoteDraft.balanceCollected,
    };
    if (confirmSave && !window.confirm("Save these booking changes? This updates the operator record" +
      (selectedJob.status === "CONFIRMED" ? " and reschedules its calendar event." : "."))) return;
    if (confirmSave) setIsSaving(true);
    setActionError("");
    const expected = {
      preferredDate: payload.preferredDate,
      preferredTime: payload.preferredTime,
      ...(estimatedTimeHours !== undefined ? { estimatedTimeHours } : {}),
      quoteTotal: payload.quoteTotal,
      depositAmount: payload.depositAmount,
      balanceDue: quoteTotal === null ? null : Math.max(quoteTotal - (depositAmount || 0), 0),
      operatorNotes: payload.operatorNotes,
      actualDurationHours: payload.actualDurationHours,
      balanceCollected: payload.balanceCollected,
    };
    try {
      await updateBooking(payload);
      return await reloadAndVerifyJob(selectedJob.requestId, expected);
    } catch (error) {
      const saved = await recoverSavedJob(() => reloadJob(selectedJob.requestId), (job) => matchesExpectedFields(job, expected));
      if (saved) return saved;
      setActionError(actionErrorMessage(error));
      if (error.status === 401) lockDashboard("Your session expired. Sign in again.");
    } finally { if (confirmSave) setIsSaving(false); }
  }

  async function handleSendDeposit() {
    if (isDemoMode || !selectedJob) return;
    if (quoteDraft.quoteTotal === "" || quoteDraft.depositAmount === "") {
      setActionError("Enter both a quote total and deposit amount before recording the deposit."); return;
    }
    const quoteTotal = Number(quoteDraft.quoteTotal);
    const depositAmount = Number(quoteDraft.depositAmount);
    if (![quoteTotal, depositAmount].every((value) => Number.isFinite(value) && value >= 0 && value <= 100_000_000)) {
      setActionError("Quote and deposit must be valid nonnegative amounts."); return;
    }
    if (depositAmount > quoteTotal) {
      setActionError("Deposit cannot exceed the quote."); return;
    }
    if (quoteDraft.depositLink.trim()) {
      try {
        const link = new URL(quoteDraft.depositLink.trim());
        if (link.protocol !== "https:" || link.username || link.password) throw new Error("Invalid link");
      } catch {
        setActionError("Enter a valid HTTPS payment link, including https://."); return;
      }
    }
    const balanceDue =
      Math.max(quoteTotal - depositAmount, 0);
    const estimatedTimeHours = quoteDraft.estimatedTimeHours === "" ? undefined : Number(quoteDraft.estimatedTimeHours);
    if (estimatedTimeHours !== undefined && (!Number.isFinite(estimatedTimeHours) || estimatedTimeHours <= 0 || estimatedTimeHours > 24)) {
      setActionError("Estimated duration must be greater than zero and no more than 24 hours."); return;
    }

    if (selectedJob.status !== "NEW") return setActionError("Quote recording requires a new request.");
    if (!window.confirm("Record the quote and deposit as manually sent? This does not send a customer message.")) return;
    setIsSaving(true);
    setActionError("");
    let scheduleAndNotesSaved = false;
    let quoteRequestCompleted = false;
    try {
      if (!await handleSave(false)) return;
      scheduleAndNotesSaved = true;
      await sendDeposit({
        jobId: selectedJob.jobId,
        requestId: selectedJob.requestId,
        quoteTotal,
        depositAmount,
        balanceDue,
        depositLink: quoteDraft.depositLink.trim(),
      });
      quoteRequestCompleted = true;
      await reloadAndVerifyJob(selectedJob.requestId, {
        status: "DEPOSIT_SENT",
        preferredDate: quoteDraft.preferredDate,
        preferredTime: quoteDraft.preferredTime,
        ...(estimatedTimeHours !== undefined ? { estimatedTimeHours } : {}),
        operatorNotes: quoteDraft.operatorNotes,
        quoteTotal, depositAmount, balanceDue,
        depositLink: quoteDraft.depositLink.trim(),
      });
    } catch (error) {
      try {
        await reloadAndVerifyJob(selectedJob.requestId, {
          status: "DEPOSIT_SENT", quoteTotal, depositAmount, balanceDue,
          depositLink: quoteDraft.depositLink.trim(),
        });
        setActionError("");
        return;
      } catch { /* Keep the failure unless readback proves the requested transition persisted. */ }
      const message = quoteRequestCompleted
        ? `The quote/deposit request completed, but the saved state could not be verified. Refresh and reconcile before retrying: ${actionErrorMessage(error)}`
        : scheduleAndNotesSaved
          ? `Schedule and notes saved, but the quote/deposit was not recorded: ${actionErrorMessage(error)}`
          : actionErrorMessage(error);
      setActionError(message);
      if (error.status === 401) lockDashboard("Your session expired. Sign in again.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleVerifyDeposit(paymentId) {
    if (isDemoMode || !selectedJob || isSaving) return;
    const savedDraft = buildQuoteDraft(selectedJob);
    if (Object.keys(savedDraft).some((field) => String(quoteDraft[field]) !== String(savedDraft[field]))) {
      setActionError("Save booking edits before checking the Square deposit.");
      return;
    }
    setIsSaving(true);
    setActionError("");
    try {
      const requestId = selectedJob.requestId;
      const receipt = await verifyDeposit({ requestId, paymentId });
      const persisted = await reloadJob(requestId);
      if (receipt.squareDepositEvidence?.paymentId !== paymentId ||
          !hasPersistedActionReceipt(persisted, receipt, requestId, "squareDepositEvidence")) {
        throw new Error("The saved Square deposit check could not be verified.");
      }
    } catch (error) {
      setActionError(error.message);
      if (error.status === 401) lockDashboard("Your session expired. Sign in again.");
    } finally { setIsSaving(false); }
  }

  async function handleBillingAction(action, invoiceId) {
    if (isDemoMode || !selectedJob || isSaving) return;
    const savedDraft = buildQuoteDraft(selectedJob);
    if (Object.keys(savedDraft).some((field) => String(quoteDraft[field]) !== String(savedDraft[field]))) {
      setActionError("Save booking edits before using Square billing.");
      return;
    }
    if (action === "createBilling" && !window.confirm(`Create or resume one Square Sandbox invoice for Request ID ${selectedJob.requestId}? Quote ${formatCurrency(selectedJob.quoteTotal)}, deposit ${formatCurrency(selectedJob.depositAmount)}, balance ${formatCurrency(selectedJob.quoteTotal - selectedJob.depositAmount)}. This publishes a manually shared payment link; it sends no customer message or automatic charge.`)) return;
    if (action === "linkBilling" && !window.confirm("Associate this existing Sandbox invoice after checking its order Request ID and saved amounts? This preserves its current Square state and does not send or publish it.")) return;
    setIsSaving(true); setActionError("");
    try {
      const actions = { createBilling, linkBilling, reconcileBilling };
      const requestId = selectedJob.requestId;
      const receipt = await actions[action]({ requestId, ...(invoiceId ? { invoiceId } : {}) });
      const persisted = await reloadJob(requestId);
      if (!receipt.squareBilling?.checkedAt ||
          !hasPersistedActionReceipt(persisted, receipt, requestId, "squareBilling")) {
        throw new Error("The saved Square billing check could not be verified.");
      }
    } catch (error) {
      if (error.status === 401) {
        lockDashboard("Your session expired. Sign in again.");
        return;
      }
      const saved = await recoverSavedJob(() => reloadJob(selectedJob.requestId),
        (job) => action === "createBilling" && hasRecoveredInvoice(job, selectedJob));
      if (!saved) setActionError(`${actionErrorMessage(error)} Inspect saved invoice identifiers before retrying.`);
    } finally { setIsSaving(false); }
  }

  async function handleCommunicationAction(payload) {
    if (isDemoMode || !selectedJob || isSaving) return null;
    setIsSaving(true); setActionError("");
    try {
      const requestId = selectedJob.requestId;
      const receipt = await recordCommunication({ requestId, ...payload });
      const persisted = await reloadJob(requestId);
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
      const persisted = await recoverSavedJob(() => reloadJob(selectedJob.requestId),
        (job) => payload.operation === "resolve" && hasCommunicationOutcome(job, payload.messageId, payload.deliveryStatus));
      if (persisted) return persisted;
      setActionError(`${actionErrorMessage(error)} Reload and inspect communication history before retrying.`);
      if (error.status === 401) lockDashboard("Your session expired. Sign in again.");
      return null;
    } finally { setIsSaving(false); }
  }

  async function handleTerminalAction(action, reasonCode, reasonNote) {
    if (isDemoMode || !selectedJob || isSaving) return null;
    const savedDraft = buildQuoteDraft(selectedJob);
    if (!selectedJob.terminalState?.pending && Object.keys(savedDraft).some((field) => String(quoteDraft[field]) !== String(savedDraft[field]))) {
      setActionError("Save or discard booking edits before closing this booking."); return null;
    }
    setIsSaving(true); setActionError("");
    try {
      const actions = { markLost, cancelBooking, correctTerminalReason };
      const requestId = selectedJob.requestId;
      const receipt = await actions[action]({ requestId, reasonCode, reasonNote });
      const updated = await reloadJob(requestId);
      const target = action === "markLost" ? "LOST" : action === "cancelBooking" ? "CANCELLED" : selectedJob.status;
      if (updated.status !== target || updated.terminalState?.pending ||
          !hasPersistedActionReceipt(updated, receipt, requestId, "terminalState")) {
        throw new Error("The saved booking closure could not be verified.");
      }
      setStatusFilter("closed");
      return updated;
    } catch (error) {
      setActionError(`${error.message} Reload the booking and inspect its pending state, Sheets and calendars before retrying.`);
      if (error.status === 401) lockDashboard("Your session expired. Sign in again.");
      else { try { await reloadJob(selectedJob.requestId); } catch { /* Preserve the original error. */ } }
      return null;
    } finally { setIsSaving(false); }
  }

  async function handleConfirm() {
    if (isDemoMode || selectedJob.status !== "DEPOSIT_SENT") return;
    if (!window.confirm("Have you manually verified customer acceptance, payment, and schedule? Confirm booking and create a calendar event?")) return;
    setIsSaving(true);
    setActionError("");
    try {
      if (!await handleSave(false)) return;
      const updatedJob = await confirmBooking({
        jobId: selectedJob.jobId,
        requestId: selectedJob.requestId,
      });
      await reloadAndVerifyJob(selectedJob.requestId, {
        status: "CONFIRMED", calendarEventId: updatedJob.calendarEventId,
      });
    } catch (error) {
      try {
        const persisted = await reloadJob(selectedJob.requestId);
        if (hasConfirmedCalendarEvent(persisted)) {
          setActionError("");
          return;
        }
      } catch { /* Keep the original action failure if readback is unavailable. */ }
      setActionError(actionErrorMessage(error));
      if (error.status === 401) lockDashboard("Your session expired. Sign in again.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleComplete() {
    if (isDemoMode || selectedJob.status !== "CONFIRMED") return;
    if (!quoteDraft.actualDurationHours || Number(quoteDraft.actualDurationHours) <= 0) return setActionError("Enter a positive actual duration before completing.");
    if (!window.confirm("Mark this job complete? Verify job completion and outstanding payment separately.")) return;
    setIsSaving(true);
    setActionError("");
    try {
      const saved = await handleSave(false);
      if (!saved) return;
      const updatedJob = await completeJob({
        jobId: selectedJob.jobId,
        requestId: selectedJob.requestId,
        actualDurationHours: saved.actualDurationHours,
      });
      await reloadAndVerifyJob(selectedJob.requestId, {
        status: "DONE", actualDurationHours: updatedJob.actualDurationHours,
      });
    } catch (error) {
      try {
        const persisted = await reloadAndVerifyJob(selectedJob.requestId, {
          status: "DONE", actualDurationHours: Number(quoteDraft.actualDurationHours),
        });
        if (persisted.status === "DONE") {
          setActionError("");
          return;
        }
      } catch { /* Keep the original action failure if readback does not prove completion. */ }
      setActionError(actionErrorMessage(error));
      if (error.status === 401) lockDashboard("Your session expired. Sign in again.");
    } finally {
      setIsSaving(false);
    }
  }

  const feedback = useSaveFeedback(isSaving, actionError, isUnlocked, selectedJob);

  const visibleJobs = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return filteredJobs;
    return filteredJobs.filter((job) => [job.customerName, job.jobId, job.serviceType, job.phone, job.email, job.pickupAddress, job.dropoffAddress]
      .some((value) => String(value || "").toLowerCase().includes(query)));
  }, [filteredJobs, search]);

  const isDraftDirty = useMemo(() => {
    const savedDraft = buildQuoteDraft(selectedJob);
    return Object.keys(savedDraft).some((field) => String(quoteDraft[field]) !== String(savedDraft[field]));
  }, [quoteDraft, selectedJob]);

  const toggleFocus = useCallback(() => {
    const apply = () => setIsFocused((focused) => !focused);
    if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) apply();
    else document.startViewTransition(() => flushSync(apply));
  }, []);

  function selectJob(requestId) {
    setSelectedRequestId(requestId);
    // On narrow screens the detail sits below the queue, so bring it into view.
    if (window.matchMedia("(max-width: 860px)").matches) {
      window.requestAnimationFrame(() => document.querySelector(".detail-panel")?.scrollIntoView({ block: "start" }));
    }
  }

  // Shortcuts only navigate. Nothing that writes is bound to a key.
  useEffect(() => {
    if (!isUnlocked) return undefined;
    function onKey(event) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "Escape") {
        if (isFocused) toggleFocus();
        return;
      }
      if (!shortcutsOn || event.target.closest?.("input, textarea, select, [contenteditable]")) return;
      const key = event.key.toLowerCase();
      if (key === "r" && !isLoading && !isSaving) setReloadKey((value) => value + 1);
      else if (key === "f" && selectedJob) toggleFocus();
      else if (key === "/" && !isFocused) searchRef.current?.focus();
      else if (/^[1-6]$/.test(key)) setActiveTab(JOB_TABS[Number(key) - 1][0]);
      else if ((key === "j" || key === "k") && visibleJobs.length && !isDraftDirty && !isSaving) {
        const index = visibleJobs.findIndex((job) => job.requestId === selectedJob?.requestId);
        const next = visibleJobs[Math.min(Math.max(index + (key === "j" ? 1 : -1), 0), visibleJobs.length - 1)];
        setSelectedRequestId(next.requestId);
      } else return;
      event.preventDefault();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isUnlocked, shortcutsOn, isLoading, isSaving, isFocused, isDraftDirty, selectedJob, visibleJobs, toggleFocus]);

  if (isCheckingSession) {
    return <LoginGate isCheckingSession />;
  }

  if (!isUnlocked) {
    return <LoginGate onUnlock={handleUnlock} errorMessage={loginError} />;
  }

  const status = isLoading
    ? "Syncing live jobs..."
    : isSaving
      ? "Saving live job updates..."
      : dataError
        ? "Unable to load jobs"
        : isDemoMode ? "Demo data" : "Jobs loaded";
  const monthName = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", month: "long" }).format(new Date());
  const showDetail = Boolean(selectedJob) && !isLoading && !dataError;
  const focused = isFocused && showDetail;
  const saveState = feedback.requestId === selectedJob?.requestId ? feedback.state : "idle";

  return (
    <main className={`app-shell${focused ? " is-focused" : ""}`}>
      <AppHeader
        status={status}
        hasError={Boolean(dataError)}
        isBusy={isLoading || isSaving}
        monthName={monthName}
        monthRevenue={todayStats.monthRevenue}
        monthCompleted={todayStats.monthCompleted}
        onRefresh={() => setReloadKey((key) => key + 1)}
        isRefreshDisabled={isLoading}
        onSignOut={isDemoMode ? null : handleLogout}
        shortcutsOn={shortcutsOn}
        onToggleShortcuts={() => setShortcutsOn((on) => !on)}
      />
      <div className={`scan${isLoading || isSaving ? " scan--on" : ""}`} aria-hidden="true" />

      <div className="dashboard-notices">
        {isDemoMode ? <p role="status">Demonstration mode: synthetic records only. Remove ?demo=1 for live data.</p> : null}
        {dataError ? <p role="alert">Could not load jobs: {dataError}</p> : null}
        {malformedCount ? <p role="alert">Skipped {malformedCount} malformed booking record{malformedCount === 1 ? "" : "s"}; check the source sheet mapping.</p> : null}
        {identityIssueCount ? <p role="alert">Skipped {identityIssueCount} Sheet row{identityIssueCount === 1 ? "" : "s"} with missing or unmatched Request IDs. Saved job details may be incomplete. Restore the original Request IDs in the workbook, then refresh to enable changes.</p> : null}
        {actionError ? <p role="alert">Could not save job: {actionError}</p> : null}
        {feedback.state === "success" && saveState === "idle" ? <p className="notice--verified" role="status">Saved and verified for {feedback.name}.</p> : null}
      </div>

      <section className="overview" aria-label="Today">
        <div className="stats-grid">
          <StatCard label="Jobs today" value={<AnimatedNumber value={todayStats.jobsToday} />} helper="Confirmed or done today" />
          <StatCard label="New requests" value={<AnimatedNumber value={stats.pending} />} helper="Needs quote and deposit" accent={stats.pending ? "gold" : ""} />
          <StatCard label="Deposit not paid" value={<AnimatedNumber value={todayStats.depositUnpaid} />} helper="Deposit not yet verified or marked" accent={todayStats.depositUnpaid ? "gold" : ""} />
          <StatCard label="To collect today" value={<AnimatedNumber value={todayStats.collectToday} format={formatCurrency} />} helper="Balance on today's jobs" />
        </div>
        <dl className="more-figures">
          {[
            ["Confirmed today", stats.confirmedToday, String, "Jobs locked for dispatch"],
            ["Balance to collect", stats.balanceOpen, formatCurrency, "Outstanding on-site total"],
            ["Completed revenue", stats.revenueCompleted, formatCurrency, "Closed jobs in this view"],
            ["Lost leads", stats.lost, String, "Unconfirmed requests closed"],
            ["Cancelled bookings", stats.cancelled, String, "Confirmed jobs closed"],
          ].map(([label, value, format, helper]) => (
            <div key={label} title={helper}>
              <dt>{label}</dt>
              <dd><AnimatedNumber value={value} format={format} /><span className="visually-hidden">, {helper}</span></dd>
            </div>
          ))}
        </dl>
        <details className="workflow">
          <summary>Current workflow</summary>
          <div>
            <h2>Current workflow</h2>
            <p>Review booking requests, record quote details, and track job status.</p>
            <p>Review the request and availability, then save the quote and deposit details. Square Sandbox billing can create an invoice and reconcile deposit and balance payments. Confirm a job only after checking the client and payment.</p>
            <p>Confirming records the status and creates a Jobs calendar event. Completing records the job as done. Preview and approve customer messages here, then send them manually from email or Quo and record the result.</p>
          </div>
        </details>
      </section>

      <section className="dashboard-grid">
        <aside className="list-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">Job pipeline</p>
              <h2>Bookings</h2>
            </div>
            <span>{visibleJobs.length} records</span>
          </div>

          <label className="search" data-key={shortcutsOn ? "/" : undefined}>
            <Icon name="search" size={16} />
            <span className="visually-hidden">Search bookings</span>
            <input ref={searchRef} type="search" placeholder="Search bookings" value={search} onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Escape" && search) { event.preventDefault(); setSearch(""); } }} />
          </label>

          <div className="job-filters" role="group" aria-label="Filter bookings">
            {[ ["active", "Active"], ["closed", "Closed"], ["all", "All"] ].map(([value, label]) => <button type="button" key={value} aria-pressed={statusFilter === value} onClick={() => setStatusFilter(value)}>{label}</button>)}
          </div>

          <div className="job-list" data-key={shortcutsOn ? "J / K" : undefined}>
            {isLoading ? <p role="status">Loading jobs…</p> : null}
            {!isLoading && dataError ? <div role="alert"><p>Jobs could not be loaded.</p><button type="button" className="button button--secondary" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div> : null}
            {!isLoading && !dataError && filteredJobs.length === 0 ? (
              <p role="status">{jobs.length ? "No bookings match this filter." : "No jobs found. New booking requests will appear here when received."}</p>
            ) : null}
            {!isLoading && !dataError && filteredJobs.length > 0 && visibleJobs.length === 0 ? <p role="status">No bookings match this search.</p> : null}
            {!isLoading && !dataError ? visibleJobs.map((job) => (
              <JobCard
                key={job.requestId}
                job={job}
                isActive={job.requestId === selectedJob?.requestId}
                onSelect={selectJob}
              />
            )) : null}
          </div>
        </aside>

        {showDetail ? (
          <JobDetail
            key={selectedJob.requestId}
            job={selectedJob}
            quoteDraft={quoteDraft}
            onQuoteChange={handleQuoteChange}
            onSendDeposit={handleSendDeposit}
            onVerifyDeposit={handleVerifyDeposit}
            onBillingAction={handleBillingAction}
            onCommunicationAction={handleCommunicationAction}
            onTerminalAction={handleTerminalAction}
            onSave={handleSave}
            onConfirm={handleConfirm}
            onComplete={handleComplete}
            isSaving={isSaving}
            isReadOnly={isDemoMode || identityIssueCount > 0}
            tab={activeTab}
            onTabChange={setActiveTab}
            isFocused={focused}
            onToggleFocus={toggleFocus}
            saveState={saveState}
            shortcutsOn={shortcutsOn}
          />
        ) : null}
      </section>
    </main>
  );
}
