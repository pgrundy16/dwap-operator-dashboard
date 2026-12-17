import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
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
  resetDemo,
} from "./lib/api";
import { LoginGate } from "./components/LoginGate";
import { StatCard } from "./components/StatCard";
import { JobDetail, JOB_TABS } from "./components/JobDetail";
import { AppHeader } from "./components/AppHeader";
import { AnimatedNumber } from "./components/AnimatedNumber";
import { Icon } from "./components/icons";
import { CommandPalette } from "./components/CommandPalette";
import { Dock } from "./components/Dock";
const PipelinePage = lazy(() => import("./components/PipelinePage").then((m) => ({ default: m.PipelinePage })));
const WeekPage = lazy(() => import("./components/WeekPage").then((m) => ({ default: m.WeekPage })));
const DispatchPage = lazy(() => import("./components/DispatchPage").then((m) => ({ default: m.DispatchPage })));
const FinancesPage = lazy(() => import("./components/FinancesPage").then((m) => ({ default: m.FinancesPage })));
import { DemoChip } from "./components/DemoChip";
import { PageBoundary } from "./components/PageBoundary";
import { NextUp } from "./components/NextUp";
import { WORKSPACES } from "./components/Dock";
import { summarise } from "./lib/finance";
import { useDocumentTitle, useJumpShortcut } from "./lib/hooks";
import { useSaveFeedback } from "./components/useSaveFeedback";
import { useConfirm } from "./components/ConfirmSheet";
import { messageFor } from "./components/CommunicationPanel";
import { QueueList } from "./components/QueueList";
import { TodayStrip } from "./components/TodayStrip";
import { buildQuoteDraft, mergeDraft } from "./lib/draft";
import { restoreFocusAfterAction } from "./lib/focusReturn";
import { useStableCallback } from "./lib/useStable";
import { openBooking, withTransition } from "./lib/motion";
import { formatCurrency, formatJobTime } from "./lib/formatters";
import { confirmedMessage, doneMessage } from "./lib/outcomes";
import { calculateJobMetrics, calculateTodayMetrics, compareQueue, conflictMap, findConflicts, isDepositUnpaid, isScheduledToday } from "./lib/jobMetrics";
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

const BASE_TITLE = "Operator Dashboard";

export default function App() {
  const confirm = useConfirm();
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
  // What just happened, in the product's own terms, with the next step when there is one. Fades after a while.
  const [outcome, setOutcome] = useState("");
  const [statusFilter, setStatusFilterRaw] = useState("active");
  const [quickFilter, setQuickFilter] = useState("");
  // Phones show the queue or one booking, not both stacked.
  const [mobileView, setMobileView] = useState("list");
  const setStatusFilter = (value) => { setQuickFilter(""); setStatusFilterRaw(value); };
  // View-only state. It never feeds a request.
  const [activeTab, setActiveTab] = useState("overview");
  const [isFocused, setIsFocused] = useState(false);
  const [search, setSearch] = useState("");
  const [shortcutsOn, setShortcutsOn] = useState(true);
  const [paletteOpen, setPaletteOpen] = useState(false);
  // Workspaces: the dock switches the whole page. ?view= lets a link open one directly.
  const [view, setViewRaw] = useState(() => { const v = new URLSearchParams(window.location.search).get("view"); return ["week", "dispatch", "operations", "pipeline", "finances"].includes(v) ? v : "operations"; });
  const viewRef = useRef(view);
  useEffect(() => { viewRef.current = view; }, [view]);
  const searchRef = useRef(null);

  useEffect(() => {
    if (!outcome) return undefined;
    const timer = window.setTimeout(() => setOutcome(""), 12000);
    return () => window.clearTimeout(timer);
  }, [outcome]);

  // The browser tab says how many new requests still need a quote, so the count is visible from another tab.
  const newRequestCount = useMemo(() => jobs.filter((job) => job.status === "NEW").length, [jobs]);
  useDocumentTitle(BASE_TITLE, newRequestCount);

  const lockDashboard = useCallback((message = "") => {
    setOutcome("");
    setSearch("");
    setPaletteOpen(false);
    setMobileView("list");
    setIsFocused(false);
    setQuickFilter("");
    setStatusFilterRaw("active");
    setActiveTab("overview");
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
        const result = await fetchJobs();
        if (!isMounted) return;
        setJobs(result.jobs);
        setMalformedCount(result.rejectedCount);
        setIdentityIssueCount(result.identityIssueCount);
        // Only an initial load may choose a default. Never replace a missing explicit target.
        setSelectedRequestId((current) => current || result.jobs.filter((job) =>
          !["LOST", "CANCELLED", "DONE"].includes(job.status)).sort(compareQueue)[0]?.requestId || "");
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

  const conflicts = useMemo(() => conflictMap(jobs), [jobs]);
  const filteredJobs = useMemo(() => {
    const quick = {
      new: (job) => job.status === "NEW", awaiting: (job) => job.status === "DEPOSIT_SENT", deposit: isDepositUnpaid,
      today: (job) => isScheduledToday(job), conflict: (job) => conflicts.has(job.requestId),
    }[quickFilter];
    const matches = quick || ((job) => statusFilter === "all" ||
      (statusFilter === "closed" ? ["LOST", "CANCELLED", "DONE"].includes(job.status) : !["LOST", "CANCELLED", "DONE"].includes(job.status)));
    return jobs.filter(matches).sort(compareQueue);
  }, [jobs, statusFilter, quickFilter, conflicts]);
  const selectedJob = useMemo(
    () => selectedRequestId ? selectBooking(jobs, selectedRequestId) : undefined,
    [jobs, selectedRequestId],
  );

  // A refreshed copy of the same booking is merged into the draft, never swapped in over it, so a failed save or a
  // background reload cannot discard what the operator typed. A different booking starts from its saved values.
  const draftBaseline = useRef({ requestId: "", draft: buildQuoteDraft(null) });
  useLayoutEffect(() => {
    if (!selectedJob && selectedRequestId) return; // Keep a missing row’s draft for recovery.
    const next = buildQuoteDraft(selectedJob);
    const previous = draftBaseline.current;
    const requestId = selectedJob?.requestId || "";
    draftBaseline.current = { requestId, draft: next };
    setQuoteDraft((current) => (requestId && previous.requestId === requestId ? mergeDraft(previous.draft, next, current) : next));
  }, [selectedJob, selectedRequestId]);

  // Keep the selection across reloads within this tab and session only.
  useEffect(() => {
    if (isDemoMode || isCheckingSession) return;
    const dwapSelection = isUnlocked && selectedJob
      ? { requestId: selectedJob.requestId, filter: statusFilter, expiresAt: sessionExpiresAt }
      : null;
    window.history.replaceState({ ...window.history.state, dwapSelection }, "");
  }, [isCheckingSession, isUnlocked, selectedJob, sessionExpiresAt, statusFilter]);

  const stats = useMemo(() => calculateJobMetrics(jobs), [jobs]);
  const toggleQuick = (name) => setQuickFilter((current) => (current === name ? "" : name));
  const QUICK_FILTERS = [["new", "New requests"], ["awaiting", "Awaiting deposit"], ["deposit", "Deposit not paid"], ["today", "Jobs today"], ["conflict", "Conflicts"]];
  const quickLabel = Object.fromEntries(QUICK_FILTERS)[quickFilter];

  const todayJobs = useMemo(() => jobs.filter((job) => isScheduledToday(job)), [jobs]);
  const todayStats = useMemo(() => calculateTodayMetrics(jobs), [jobs]);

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
    if (isSaving || !await allowDiscard()) return;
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
    if (!selectedJob) return;
    const quoteTotal = quoteDraft.quoteTotal === "" ? null : Number(quoteDraft.quoteTotal);
    const depositAmount = quoteDraft.depositAmount === "" ? null : Number(quoteDraft.depositAmount);
    const actualDurationHours = quoteDraft.actualDurationHours === "" ? null : Number(quoteDraft.actualDurationHours);
    const estimatedTimeHours = quoteDraft.estimatedTimeHours === "" ? undefined : Number(quoteDraft.estimatedTimeHours);
    if (estimatedTimeHours !== undefined && (!Number.isFinite(estimatedTimeHours) || estimatedTimeHours <= 0 || estimatedTimeHours > 24)) {
      setActionError("Estimated hours must be more than 0 and no more than 24."); return;
    }
    if (actualDurationHours !== null && actualDurationHours <= 0) { setActionError("Enter the actual hours worked (more than 0)."); return; }
    if ([quoteTotal, depositAmount, actualDurationHours].some((value) => value !== null && (!Number.isFinite(value) || value < 0))) {
      setActionError("Enter amounts and hours as numbers, 0 or more."); return;
    }
    if (quoteTotal !== null && quoteTotal > 100_000_000 || depositAmount !== null && depositAmount > 100_000_000 || actualDurationHours !== null && actualDurationHours > 1000) {
      setActionError("An amount or the hours is too large. Check for an extra digit."); return;
    }
    if (!quoteDraft.preferredDate || !quoteDraft.preferredTime || !/^\d{4}-\d{2}-\d{2}$/.test(quoteDraft.preferredDate) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(quoteDraft.preferredTime)) {
      setActionError("Choose a date and time for the booking."); return;
    }
    if (quoteTotal === null && depositAmount !== null) {
      setActionError("Record the quote first, then the deposit."); return;
    }
    if (quoteTotal !== null && depositAmount !== null && depositAmount > quoteTotal) {
      setActionError("The deposit can't be more than the quote."); return;
    }
    const payload = {
      jobId: selectedJob.jobId, requestId: selectedJob.requestId,
      preferredDate: quoteDraft.preferredDate, preferredTime: quoteDraft.preferredTime,
      ...(estimatedTimeHours !== undefined ? { estimatedTimeHours } : {}),
      quoteTotal, depositAmount, actualDurationHours,
      operatorNotes: quoteDraft.operatorNotes,
      balanceCollected: quoteDraft.balanceCollected,
    };
    if (confirmSave && !await confirm({
      title: "Save booking changes",
      details: [["Request ID", selectedJob.requestId]],
      will: ["Update the operator record with the values shown", ...(selectedJob.status === "CONFIRMED" ? ["Reschedule its calendar event"] : [])],
      willNot: ["Message the customer"],
      confirmLabel: "Save changes",
    })) return;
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
    if (!selectedJob) return;
    if (quoteDraft.quoteTotal === "" || quoteDraft.depositAmount === "") {
      setActionError("Enter both the quote total and the deposit amount (0 if none)."); return;
    }
    const quoteTotal = Number(quoteDraft.quoteTotal);
    const depositAmount = Number(quoteDraft.depositAmount);
    if (![quoteTotal, depositAmount].every((value) => Number.isFinite(value) && value >= 0 && value <= 100_000_000)) {
      setActionError("Enter the quote and deposit as dollar amounts, 0 or more."); return;
    }
    if (depositAmount > quoteTotal) {
      setActionError("The deposit can't be more than the quote."); return;
    }
    if (quoteDraft.depositLink.trim()) {
      try {
        const link = new URL(quoteDraft.depositLink.trim());
        if (link.protocol !== "https:" || link.username || link.password) throw new Error("Invalid link");
      } catch {
        setActionError("Paste a payment link that starts with https://."); return;
      }
    }
    const balanceDue =
      Math.max(quoteTotal - depositAmount, 0);
    const estimatedTimeHours = quoteDraft.estimatedTimeHours === "" ? undefined : Number(quoteDraft.estimatedTimeHours);
    if (estimatedTimeHours !== undefined && (!Number.isFinite(estimatedTimeHours) || estimatedTimeHours <= 0 || estimatedTimeHours > 24)) {
      setActionError("Estimated hours must be more than 0 and no more than 24."); return;
    }

    if (selectedJob.status !== "NEW") return setActionError("A quote can only be recorded while the booking is a new request.");
    if (!await confirm({
      title: "Record quote and deposit",
      question: "Record these as manually sent?",
      details: [["Quote", formatCurrency(Number(quoteDraft.quoteTotal))], ["Deposit", formatCurrency(Number(quoteDraft.depositAmount))]],
      will: ["Save the schedule and notes shown", "Set the status to Quote recorded"],
      willNot: ["Send anything to the customer", "Create a Square invoice or charge a card"],
      confirmLabel: "Record quote and deposit",
    })) return;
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
      setOutcome(`Quote recorded for ${selectedJob.customerName}. Share it with them yourself, then confirm once they accept.`);
    } catch (error) {
      try {
        await reloadAndVerifyJob(selectedJob.requestId, {
          status: "DEPOSIT_SENT", quoteTotal, depositAmount, balanceDue,
          depositLink: quoteDraft.depositLink.trim(),
        });
        setActionError("");
        setOutcome(`Quote recorded for ${selectedJob.customerName}. Share it with them yourself, then confirm once they accept.`);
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
    if (!selectedJob || isSaving) return;
    const savedDraft = buildQuoteDraft(selectedJob);
    if (Object.keys(savedDraft).some((field) => String(quoteDraft[field]) !== String(savedDraft[field]))) {
      setActionError("Save your booking edits first, then check the Square deposit.");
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
    if (!selectedJob || isSaving) return;
    const savedDraft = buildQuoteDraft(selectedJob);
    if (Object.keys(savedDraft).some((field) => String(quoteDraft[field]) !== String(savedDraft[field]))) {
      setActionError("Save your booking edits first, then use Square billing.");
      return;
    }
    if (action === "createBilling" && !await confirm({
      title: "Create Square Sandbox invoice",
      details: [["Request ID", selectedJob.requestId], ["Quote", formatCurrency(selectedJob.quoteTotal)], ["Deposit", formatCurrency(selectedJob.depositAmount)], ["Balance", formatCurrency(selectedJob.quoteTotal - selectedJob.depositAmount)]],
      will: ["Create or resume one invoice for this Request ID", "Publish a payment link you share yourself"],
      willNot: ["Email or text the customer", "Charge a card automatically"],
      confirmLabel: "Create invoice",
    })) return;
    if (action === "linkBilling" && !await confirm({
      title: "Associate existing invoice",
      details: [["Request ID", selectedJob.requestId]],
      will: ["Check the invoice's order Request ID and the saved amounts", "Keep the invoice's current Square state"],
      willNot: ["Send or publish the invoice"],
      confirmLabel: "Associate invoice",
    })) return;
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
    if (!selectedJob || isSaving) return null;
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
    if (!selectedJob || isSaving) return null;
    const savedDraft = buildQuoteDraft(selectedJob);
    if (!selectedJob.terminalState?.pending && Object.keys(savedDraft).some((field) => String(quoteDraft[field]) !== String(savedDraft[field]))) {
      setActionError("Save or discard your booking edits, then close this booking."); return null;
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
    if (selectedJob.status !== "DEPOSIT_SENT") return;
    const clashes = findConflicts({ ...selectedJob, preferredDate: quoteDraft.preferredDate, preferredTime: quoteDraft.preferredTime, estimatedTimeHours: quoteDraft.estimatedTimeHours }, jobs).filter((item) => item.level === "hard");
    const scheduleCheck = clashes.length ? `Overlaps ${clashes.map((item) => `${item.job.customerName} (${item.label})`).join(", ")}` : "No overlap with a confirmed booking";
    if (!await confirm({
      title: "Confirm booking",
      question: "Have you manually verified customer acceptance, payment and schedule?",
      details: [["Request ID", selectedJob.requestId], ["When", formatJobTime(quoteDraft.preferredDate, quoteDraft.preferredTime)], ["Schedule check", scheduleCheck]],
      will: ["Set the status to Confirmed", isDemoMode ? "Simulate the calendar change in memory" : "Create the Jobs calendar event and remove the lead event"],
      willNot: ["Verify payment with Square for you", "Message the customer"],
      confirmLabel: "Confirm booking",
    })) return;
    setIsSaving(true);
    setActionError("");
    try {
      if (!await handleSave(false)) return;
      const updatedJob = await confirmBooking({
        jobId: selectedJob.jobId,
        requestId: selectedJob.requestId,
      });
      const confirmed = await reloadAndVerifyJob(selectedJob.requestId, {
        status: "CONFIRMED", calendarEventId: updatedJob.calendarEventId,
      });
      setOutcome(confirmedMessage(confirmed, isDemoMode));
    } catch (error) {
      try {
        const persisted = await reloadJob(selectedJob.requestId);
        if (hasConfirmedCalendarEvent(persisted)) {
          setActionError("");
          setOutcome(confirmedMessage(persisted, isDemoMode));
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
    if (selectedJob.status !== "CONFIRMED") return;
    if (!quoteDraft.actualDurationHours || Number(quoteDraft.actualDurationHours) <= 0) return setActionError("Enter the actual hours worked (more than 0) before completing.");
    if (!await confirm({
      title: "Mark job done",
      question: "Verify job completion and outstanding payment separately.",
      details: [["Request ID", selectedJob.requestId], ["Actual duration", `${quoteDraft.actualDurationHours} h`]],
      will: ["Set the status to Done", "Update the calendar event's title and colour"],
      willNot: ["Reconcile or collect payment", "Message the customer"],
      confirmLabel: "Mark done",
    })) return;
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
      const finished = await reloadAndVerifyJob(selectedJob.requestId, {
        status: "DONE", actualDurationHours: updatedJob.actualDurationHours,
      });
      setOutcome(doneMessage(finished));
    } catch (error) {
      try {
        const persisted = await reloadAndVerifyJob(selectedJob.requestId, {
          status: "DONE", actualDurationHours: Number(quoteDraft.actualDurationHours),
        });
        if (persisted.status === "DONE") {
          setActionError("");
          setOutcome(doneMessage(persisted));
          return;
        }
      } catch { /* Keep the original action failure if readback does not prove completion. */ }
      setActionError(actionErrorMessage(error));
      if (error.status === 401) lockDashboard("Your session expired. Sign in again.");
    } finally {
      setIsSaving(false);
    }
  }

  const feedback = useSaveFeedback(isSaving, actionError, isUnlocked && !isLoading, selectedJob);

  const visibleJobs = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return filteredJobs;
    return filteredJobs.filter((job) => [job.customerName, job.jobId, job.serviceType, job.phone, job.email, job.pickupAddress, job.dropoffAddress]
      .some((value) => String(value || "").toLowerCase().includes(query)));
  }, [filteredJobs, search]);

  const isDraftDirty = useMemo(() => {
    const savedDraft = selectedJob ? buildQuoteDraft(selectedJob) : draftBaseline.current.draft;
    return Object.keys(savedDraft).some((field) => String(quoteDraft[field]) !== String(savedDraft[field]));
  }, [quoteDraft, selectedJob]);

  useEffect(() => {
    if (!isDraftDirty || !isUnlocked) return;
    function warnBeforeLeaving(event) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [isDraftDirty, isUnlocked]);

  const toggleFocus = useCallback(() => {
    withTransition(() => setIsFocused((focused) => !focused));
  }, []);

  const allowDiscard = useStableCallback(async () => !isDraftDirty || confirm({
    title: "Discard unsaved booking edits?",
    question: "Cancel to keep editing this booking.",
    details: [["Request ID", selectedRequestId]],
    will: ["Discard the changes you have not saved"],
    willNot: ["Change the saved booking"],
    confirmLabel: "Discard edits",
  }));

  async function handleDemoReset() {
    if (isSaving || !await allowDiscard()) return;
    resetDemo();
    setOutcome("");
    setIsFocused(false);
    setActiveTab("overview");
    setJobs([]);
    setIsLoading(true);
    setActionError("");
    setStatusFilter("active");
    setSearch("");
    setSelectedRequestId("");
    setMobileView("list");
    setReloadKey((key) => key + 1);
  }

  const selectJob = useStableCallback(async (requestId, destination = "operations", card) => {
    if (!requestId || isSaving || isLoading || dataError || !selectBooking(jobs, requestId)) return false;
    if (requestId !== selectedRequestId && !await allowDiscard()) return false;
    const mobile = destination === "operations" && window.matchMedia("(max-width: 720px)").matches;
    const apply = () => {
      if (requestId !== selectedRequestId) {
        setActionError("");
        setOutcome("");
      }
      if (!filteredJobs.some((job) => job.requestId === requestId)) setStatusFilter("all");
      if (!visibleJobs.some((job) => job.requestId === requestId)) setSearch("");
      setSelectedRequestId(requestId);
      setViewRaw(destination);
      if (mobile) setMobileView("detail");
    };
    if (mobile) await openBooking(card, apply);
    else apply();
    return true;
  });

  function backToBookings() {
    setMobileView("list");
    setIsFocused(false);
    window.requestAnimationFrame(() => {
      const target = document.querySelector(".job-card[aria-current]") || searchRef.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "center", behavior: "instant" });
    });
  }

  function selectFromStrip(job) { return selectJob(job.requestId); }

  // Shortcuts only navigate. Nothing that writes is bound to a key.
  useEffect(() => {
    if (!isUnlocked) return undefined;
    function onKey(event) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (document.querySelector("dialog[open]")) return;
      if (event.key === "Escape") {
        if (isFocused) toggleFocus();
        return;
      }
      if (!shortcutsOn || event.target.closest?.("input, textarea, select, [contenteditable]")) return;
      const key = event.key.toLowerCase();
      if (key === "r" && !isLoading && !isSaving) setReloadKey((value) => value + 1);
      else if (viewRef.current !== "operations") return;
      else if (key === "f" && visibleJobs.includes(selectedJob)) toggleFocus();
      else if (key === "/" && !isFocused) searchRef.current?.focus();
      else if (/^[1-9]$/.test(key) && Number(key) <= JOB_TABS.length) setActiveTab(JOB_TABS[Number(key) - 1][0]);
      else if ((key === "j" || key === "k") && visibleJobs.length && !isDraftDirty && !isSaving) {
        const index = visibleJobs.findIndex((job) => job.requestId === selectedJob?.requestId);
        const next = visibleJobs[Math.min(Math.max(index + (key === "j" ? 1 : -1), 0), visibleJobs.length - 1)];
        if (next) selectJob(next.requestId);
      } else return;
      event.preventDefault();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isUnlocked, shortcutsOn, isLoading, isSaving, isFocused, isDraftDirty, selectedJob, visibleJobs, toggleFocus]);

  // Ctrl/Cmd+K toggles the jump palette once the dashboard is unlocked.
  useJumpShortcut(isUnlocked, useCallback(() => setPaletteOpen((value) => !value), []));

  // Actions the palette offers beyond jumping. They navigate or reload; none of them writes a record.
  const paletteCommands = useMemo(() => [
    ...(!isSaving && !isLoading ? [{ id: "refresh", label: "Refresh jobs", hint: "R", run: () => setReloadKey((key) => key + 1) }] : []),
    ...(view === "operations" && visibleJobs.includes(selectedJob) ? [{ id: "focus", label: isFocused ? "Leave focus mode" : "Open focus mode", hint: "F", run: toggleFocus }] : []),
    ...(view === "operations" && !isFocused && mobileView === "list" ? [{ id: "search", label: "Search bookings", hint: "/", run: () => window.requestAnimationFrame(() => searchRef.current?.focus()) }] : []),
  ], [selectedJob, isFocused, toggleFocus, isSaving, isLoading, view, visibleJobs, mobileView]);

  const goHome = useCallback(() => window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" }), []);
  const setView = useCallback((next) => {
    // Overdrive: moving between workspaces slides in the direction of the dock order (a view transition, off under reduced motion).
    const order = ["week", "dispatch", "operations", "pipeline", "finances"];
    document.documentElement.dataset.nav = order.indexOf(next) >= order.indexOf(viewRef.current) ? "forward" : "back";
    withTransition(() => {
      if (viewRef.current === next && next === "operations") goHome();
      else window.scrollTo({ top: 0 });
      setViewRaw(next);
      setIsFocused(false);
      setMobileView("list");
    });
  }, [goHome]);
  // "g" then a letter jumps between workspaces, like the other shortcuts it only navigates.
  useEffect(() => {
    if (!isUnlocked || !shortcutsOn) return undefined;
    let armed = false; let timer = 0;
    const map = { w: "week", d: "dispatch", o: "operations", p: "pipeline", f: "finances" };
    function onKey(event) {
      if (event.metaKey || event.ctrlKey || event.altKey || document.querySelector("dialog[open]") || event.target.closest?.("input, textarea, select, [contenteditable]")) return;
      const key = event.key.toLowerCase();
      if (armed && map[key]) { event.preventDefault(); armed = false; window.clearTimeout(timer); setView(map[key]); return; }
      armed = key === "g";
      window.clearTimeout(timer);
      if (armed) timer = window.setTimeout(() => { armed = false; }, 1200);
    }
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); window.clearTimeout(timer); };
  }, [isUnlocked, shortcutsOn, setView]);
  const openInOperations = selectJob;

  // Stable identities keep the memoised booking panels from re-rendering on every keystroke.
  const stable = {
    onQuoteChange: useStableCallback(handleQuoteChange),
    onSendDeposit: useStableCallback(handleSendDeposit),
    onVerifyDeposit: useStableCallback(handleVerifyDeposit),
    onBillingAction: useStableCallback(handleBillingAction),
    onCommunicationAction: useStableCallback(handleCommunicationAction),
    onTerminalAction: useStableCallback(handleTerminalAction),
    onSave: useStableCallback(handleSave),
    onConfirm: useStableCallback(handleConfirm),
    onComplete: useStableCallback(handleComplete),
  };

  // When an action settles, return focus to where the operator was working instead of the page body.
  const wasSaving = useRef(false);
  useEffect(() => {
    if (wasSaving.current && !isSaving) restoreFocusAfterAction();
    wasSaving.current = isSaving;
  }, [isSaving]);

  const owed = useMemo(() => summarise(jobs).outstanding, [jobs]);

  if (isCheckingSession) {
    return <LoginGate isCheckingSession />;
  }

  if (!isUnlocked) {
    return <LoginGate onUnlock={handleUnlock} errorMessage={loginError} />;
  }

  const partial = malformedCount > 0 || identityIssueCount > 0;
  const available = !isLoading && !dataError;
  const complete = available && !partial;
  const loadProps = {
    isLoading, dataError: dataError || (partial ? "Some rows could not be read. Resolve the data warnings before using this workspace." : ""),
    onRetry: () => setReloadKey((key) => key + 1),
  };
  const status = isLoading
    ? "Loading bookings…"
    : isSaving
      ? isDemoMode ? "Updating sample booking…" : "Saving booking…"
      : dataError
        ? "Unable to load jobs"
        : partial ? "Incomplete booking list" : "Jobs loaded";
  const monthName = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", month: "long" }).format(new Date());
  const showDetail = Boolean(selectedJob) && !isLoading && !dataError;
  const focused = view === "operations" && isFocused && showDetail && visibleJobs.includes(selectedJob);
  const saveState = feedback.requestId === selectedJob?.requestId ? feedback.state : "idle";

  const query = search.trim();
  const hiddenBySearch = view === "operations" && Boolean(query) && Boolean(selectedJob) && !visibleJobs.some((job) => job.requestId === selectedJob.requestId);
  const selectionUnavailable = selectedRequestId && !selectedJob && !isLoading && !dataError;
  const hiddenByFilter = view === "operations" && showDetail && !filteredJobs.includes(selectedJob);
  const detailEl = selectionUnavailable || hiddenByFilter ? (
    <section className="detail-panel detail-panel--hidden" aria-label="Selected booking">
      <p role="status">{selectionUnavailable ? "This booking is unavailable. Refresh or select another booking." : "Your current filter hides the selected booking. Pick another booking or show all."}</p>
      {hiddenByFilter && <button type="button" className="button button--secondary" onClick={() => { setStatusFilter("all"); setSearch(""); }}>Show all bookings</button>}
      <button type="button" className="button button--ghost" onClick={backToBookings}>Back to bookings</button>
    </section>
  ) : hiddenBySearch ? (
    <section className="detail-panel detail-panel--hidden" aria-label="Selected booking">
      <p role="status"><strong>{visibleJobs.length ? "Pick a booking from the list." : "No booking matches your search."}</strong> The booking you had open is hidden by the search for "{query}", so its actions are not shown.</p>
      <button type="button" className="button button--secondary" onClick={() => setSearch("")}>Clear search</button>
    </section>
  ) : showDetail ? (
          <JobDetail
            key={selectedJob.requestId}
            onBack={backToBookings}
            job={selectedJob}
            jobs={jobs}
            onOpenJob={selectJob}
            quoteDraft={quoteDraft}
            onQuoteChange={stable.onQuoteChange}
            onSendDeposit={stable.onSendDeposit}
            onVerifyDeposit={stable.onVerifyDeposit}
            onBillingAction={stable.onBillingAction}
            onCommunicationAction={stable.onCommunicationAction}
            onTerminalAction={stable.onTerminalAction}
            onSave={stable.onSave}
            onConfirm={stable.onConfirm}
            onComplete={stable.onComplete}
            isSaving={isSaving}
            isReadOnly={partial}
            tab={activeTab}
            onTabChange={setActiveTab}
            isFocused={focused}
            onToggleFocus={toggleFocus}
            saveState={saveState}
            shortcutsOn={shortcutsOn}
            actionError={actionError}
          />
  ) : null;

  return (
    <main data-view={view} className={`app-shell${focused ? " is-focused" : ""}${view !== "operations" ? " app-shell--page" : ""}${mobileView === "detail" ? " app-shell--detail" : ""}`}>
      <a className="skip-link" href="#page-start" onClick={(e) => { e.preventDefault(); document.getElementById("page-start")?.focus(); }}>Skip to content</a>
      <AppHeader
        dock={<Dock variant="header" current={view} onSelect={setView} shortcutsOn={shortcutsOn} />}
        title={WORKSPACES.find((w) => w.id === view)?.name}
        demo={<DemoChip view={view} isDemo={isDemoMode} onReset={isDemoMode ? handleDemoReset : null} />}
        owed={complete ? owed : null}
        onOpenFinances={() => setView("finances")}
        status={status}
        hasError={Boolean(dataError)}
        isBusy={isLoading || isSaving}
        monthName={monthName}
        monthRevenue={complete ? todayStats.monthRevenue : null}
        monthCompleted={todayStats.monthCompleted}
        onRefresh={() => setReloadKey((key) => key + 1)}
        isRefreshDisabled={isLoading || isSaving}
        onSignOut={isDemoMode ? null : handleLogout}
        shortcutsOn={shortcutsOn}
        onToggleShortcuts={() => setShortcutsOn((on) => !on)}
        onOpenPalette={() => setPaletteOpen(true)}
      />
      <span id="page-start" tabIndex={-1} />
      {!complete || view === "pipeline" || view === "finances" ? null : <NextUp jobs={jobs} onOpen={openInOperations} skipToday={view === "operations"} />}
      <div className={`scan${isLoading || isSaving ? " scan--on" : ""}`} aria-hidden="true" />

      <CommandPalette open={paletteOpen} jobs={available ? jobs : []} commands={paletteCommands} onClose={() => setPaletteOpen(false)} onSelectJob={selectJob} onTab={(tab) => { setActiveTab(tab); if (selectedJob) selectJob(selectedJob.requestId); }} />
      <div className="dashboard-notices">
        {malformedCount ? <p role="alert">Partial list. Changes are disabled. Skipped {malformedCount} malformed booking record{malformedCount === 1 ? "" : "s"}; check the source sheet mapping.</p> : null}
        {identityIssueCount ? <p role="alert">Skipped {identityIssueCount} Sheet row{identityIssueCount === 1 ? "" : "s"} with missing or unmatched Request IDs. Saved job details may be incomplete. Restore the original Request IDs in the workbook, then refresh to enable changes.</p> : null}
        {actionError ? <p role="alert">Could not save job: {actionError}</p> : null}
        {outcome ? <p className="notice--verified" role="status"><span className="notice__text"><Icon name="check" size={16} />{outcome}</span> <button type="button" className="button button--ghost" onClick={() => setOutcome("")}>Dismiss</button></p>
          : feedback.state === "success" && saveState === "idle" ? <p className="notice--verified" role="status">Saved and verified for {feedback.name}.</p> : null}
      </div>

      {complete && <section className="overview" aria-label="Today" data-mobile={mobileView} hidden={view !== "operations"}>
        <div className="stats-grid">
          <StatCard label="Jobs today" value={<AnimatedNumber value={todayStats.jobsToday} />} helper="Confirmed or done today" pressed={quickFilter === "today"} onToggle={() => toggleQuick("today")} />
          <StatCard label="New requests" value={<AnimatedNumber value={stats.pending} />} helper="Needs quote and deposit" accent={stats.pending ? "gold" : ""} pressed={quickFilter === "new"} onToggle={() => toggleQuick("new")} />
          <StatCard label="Deposit not paid" value={<AnimatedNumber value={todayStats.depositUnpaid} />} helper="Deposit not yet verified or marked" accent={todayStats.depositUnpaid ? "gold" : ""} pressed={quickFilter === "deposit"} onToggle={() => toggleQuick("deposit")} />
          <StatCard label="To collect today" value={<AnimatedNumber value={todayStats.collectToday} format={formatCurrency} />} helper="Balance on today's jobs" pressed={quickFilter === "today"} onToggle={() => toggleQuick("today")} />
        </div>
        <TodayStrip jobs={todayJobs} selectedRequestId={selectedJob?.requestId} onSelect={selectFromStrip} conflicts={conflicts} />
        <details className="workflow">
          <summary>How this works</summary>
          <ul>
            <li>Record the quote and deposit you prepared outside the dashboard, then confirm once you have checked acceptance, payment and schedule.</li>
            <li>Confirming records the status and creates a Jobs calendar event. Completing marks the job done.</li>
            <li>Customer messages are approved here and sent by you from email or Quo; record the result afterwards.</li>
          </ul>
        </details>
      </section>}

      <PageBoundary resetKey={view}>
      <Suspense fallback={<p className="page-loading" role="status">Loading…</p>}>
      {view === "week" ? <WeekPage jobs={jobs} onOpenJob={openInOperations} {...loadProps} /> : null}
      {view === "dispatch" ? <DispatchPage jobs={jobs} onOpenJob={openInOperations} {...loadProps} /> : null}
      {view === "finances" ? <FinancesPage jobs={jobs} onOpenJob={openInOperations} {...loadProps} isDemo={isDemoMode} /> : null}
      {view === "pipeline" ? <PipelinePage jobs={jobs} selectedRequestId={selectedJob?.requestId} onSelect={(id) => selectJob(id, "pipeline")} detail={detailEl} onOpenJob={openInOperations} {...loadProps} /> : null}
      </Suspense>
      </PageBoundary>

      {view === "operations" && <section className="dashboard-grid" data-mobile={showDetail ? mobileView : "list"}>
        <aside className="list-panel">
          <div className="panel-heading">
            <div>
              <h2>Bookings</h2>
            </div>
            <span>{visibleJobs.length} {visibleJobs.length === 1 ? "booking" : "bookings"}</span>
          </div>

          <label className="search" data-key={shortcutsOn ? "/" : undefined}>
            <Icon name="search" size={16} />
            <span className="visually-hidden">Search bookings</span>
            <input ref={searchRef} type="search" placeholder="Search bookings" value={search} onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Escape" && search) { event.preventDefault(); setSearch(""); } }} />
          </label>

          <div className="job-filters" role="group" aria-label="Filter bookings">
            {[ ["active", "Active"], ["closed", "Closed"], ["all", "All"] ].map(([value, label]) => <button type="button" key={value} aria-pressed={!quickFilter && statusFilter === value} onClick={() => setStatusFilter(value)}>{label}</button>)}
            <label className="job-filters__more" data-active={quickFilter || undefined}>
              <span className="visually-hidden">Filter bookings by</span>
              <select value={quickFilter} onChange={(event) => setQuickFilter(event.target.value)} aria-label="Filter bookings by">
                <option value="">Filter</option>
                {QUICK_FILTERS.map(([value, label]) => <option key={value} value={value}>{label}{value === "conflict" && conflicts.size ? ` (${conflicts.size})` : ""}</option>)}
              </select>
            </label>
          </div>
          {quickFilter ? <p className="quick-filter" role="status">Showing: {quickLabel} <button type="button" className="button button--ghost" onClick={() => setQuickFilter("")}>Clear</button></p> : null}

          <div className="job-list" data-key={shortcutsOn ? "J / K" : undefined} aria-busy={isLoading || undefined}>
            {isLoading ? <><p role="status">Loading jobs…</p>{[0, 1, 2].map((n) => <div key={n} className="job-card job-card--skeleton" aria-hidden="true"><i /><i /><i /></div>)}</> : null}
            {!isLoading && dataError ? <div role="alert"><p>Jobs could not be loaded: {dataError}</p><button type="button" className="button button--secondary" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div> : null}
            {complete && filteredJobs.length === 0 ? (
              <p role="status">{jobs.length ? "No bookings match this filter." : <>No bookings yet. New requests appear here as customers submit them, starting under “Needs a quote”. Want to look around first? <a href="?demo=1">Open the sample data</a>.</>}</p>
            ) : null}
            {!isLoading && !dataError && filteredJobs.length > 0 && visibleJobs.length === 0 ? <p role="status">No bookings match this search.</p> : null}
            {complete && statusFilter === "active" && !quickFilter && !search && jobs.length > 0 && !jobs.some((job) => ["NEW", "DEPOSIT_SENT"].includes(job.status))
              ? <p className="queue-clear" role="status"><Icon name="check" size={14} /> Nothing is waiting on a quote or a deposit.</p> : null}
            {!isLoading && !dataError ? <QueueList jobs={visibleJobs} selectedRequestId={selectedJob?.requestId} onSelect={selectJob} conflicts={conflicts} /> : null}
          </div>
        </aside>

        {available ? detailEl : null}
      </section>}
      <Dock variant="float" current={view} onSelect={setView} showLabels />
    </main>
  );
}
