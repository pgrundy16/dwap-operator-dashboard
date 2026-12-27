import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { resetDemo } from "./lib/api";
import { LoginGate } from "./components/LoginGate";
import { StatCard } from "./components/StatCard";
import { JobDetail, JOB_TABS } from "./components/JobDetail";
import { AppHeader } from "./components/AppHeader";
import { AnimatedNumber } from "./components/AnimatedNumber";
import { Icon } from "./components/icons";
import { HelpDialog } from "./components/HelpDialog";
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
import { QueueList } from "./components/QueueList";
import { TodayStrip } from "./components/TodayStrip";
import { restoreFocusAfterAction } from "./lib/focusReturn";
import { useStableCallback } from "./lib/useStable";
import { OperatorContext } from "./lib/operatorContext";
import { selectBooking } from "./lib/actionRecovery";
import { openBooking, withTransition } from "./lib/motion";
import { bookingLines, formatCurrency } from "./lib/formatters";
import { calculateJobMetrics, calculateTodayMetrics, compareQueue, conflictMap, isDepositUnpaid, isScheduledToday, owesBalance } from "./lib/jobMetrics";
import { useSession, SESSION_EXPIRED } from "./lib/useSession";
import { useJobs, useJobSelection } from "./lib/useJobs";
import { useBookingDraft } from "./lib/useBookingDraft";
import { useJobActions } from "./lib/useJobActions";
import { usePlace } from "./lib/usePlace";
import { matchesSearch } from "./lib/search";

const isDemoMode = new URLSearchParams(window.location.search).get("demo") === "1";

const BASE_TITLE = "Operator Dashboard";

export default function App() {
  const confirm = useConfirm();
  // A selection saved for this tab and session can come back after a reload, never after sign-out.
  const session = useSession({
    demo: isDemoMode,
    onRestore: (restored) => {
      const saved = window.history.state?.dwapSelection;
      if (saved && saved.expiresAt === restored.expiresAt) {
        selection.select(saved.requestId);
        setStatusFilter(saved.filter);
      }
    },
  });
  const isUnlocked = session.isAuthenticated;
  const isCheckingSession = session.isChecking;
  const store = useJobs({ enabled: isUnlocked, generation: session.generation, isCurrent: session.isCurrent, onUnauthorized: () => session.lock(SESSION_EXPIRED) });
  const { jobs, isLoading, error: dataError, rejectedCount: malformedCount, identityIssueCount, refresh } = store;
  const selection = useJobSelection(jobs);
  const selectedRequestId = selection.requestId;
  const selectedJob = selection.selectedJob;
  const draftState = useBookingDraft(selectedJob, selectedRequestId);
  const quoteDraft = draftState.draft;
  const isDraftDirty = draftState.dirty;
  // What just happened, in the product's own terms, with the next step when there is one. Fades after a while.
  const [outcome, setOutcome] = useState("");
  const [statusFilter, setStatusFilterRaw] = useState("active");
  const [quickFilter, setQuickFilterRaw] = useState("");
  // The booking an action just finished on stays open even when its new status takes it out of the filter.
  const [keptId, setKeptId] = useState("");
  const setQuickFilter = (value) => { setKeptId(""); setQuickFilterRaw(value); };
  // Phones show the queue or one booking, not both stacked.
  const [mobileView, setMobileView] = useState("list");
  const setStatusFilter = (value) => { setQuickFilter(""); setStatusFilterRaw(value); };
  // View-only state. It never feeds a request.
  const [activeTab, setActiveTab] = useState("overview");
  const [isFocused, setIsFocused] = useState(false);
  const [search, setSearch] = useState("");
  const [shortcutsOn, setShortcutsOn] = useState(true);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const openHelp = useCallback(() => setHelpOpen(true), []);
  const closeHelp = useCallback(() => setHelpOpen(false), []);
  // Workspaces: the dock switches the whole page. ?view= lets a link open one directly.
  const [view, setViewRaw] = useState(() => { const v = new URLSearchParams(window.location.search).get("view"); return ["week", "dispatch", "operations", "pipeline", "finances"].includes(v) ? v : "operations"; });
  // The day open in Week, the week it shows, and whether the pipeline has a booking open. Kept here so Back can return to them.
  const [weekDay, setWeekDay] = useState(null);
  const [weekAnchor, setWeekAnchor] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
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

  // Leaving the signed-in state clears everything the operator was looking at. The job list and drafts are already gone
  // by then, because they belong to a session generation that no longer exists.
  const resetView = useStableCallback(() => {
    setOutcome("");
    setSearch("");
    setPaletteOpen(false);
    setHelpOpen(false);
    setMobileView("list");
    setIsFocused(false);
    setQuickFilter("");
    setStatusFilterRaw("active");
    setActiveTab("overview");
    setWeekDay(null);
    setWeekAnchor(null);
    setDrawerOpen(false);
    selection.clear();
  });
  useEffect(() => { if (session.status === "locked") resetView(); }, [session.status, resetView]);

  // Only an initial load may choose a default. Never replace an explicit target, even one that has gone missing.
  useEffect(() => {
    if (!isUnlocked || selectedRequestId || isLoading || dataError) return;
    const first = jobs.filter((job) => !["LOST", "CANCELLED", "DONE"].includes(job.status)).sort(compareQueue)[0];
    if (first) selection.select(first.requestId);
  }, [isUnlocked, selectedRequestId, isLoading, dataError, jobs, selection]);

  const conflicts = useMemo(() => conflictMap(jobs), [jobs]);
  const filteredJobs = useMemo(() => {
    const quick = {
      new: (job) => job.status === "NEW", awaiting: (job) => job.status === "DEPOSIT_SENT", deposit: isDepositUnpaid,
      today: (job) => isScheduledToday(job), conflict: (job) => conflicts.has(job.requestId),
    }[quickFilter];
    const matches = quick || ((job) => statusFilter === "all" ||
      (statusFilter === "closed" ? ["LOST", "CANCELLED", "DONE"].includes(job.status) : owesBalance(job) || !["LOST", "CANCELLED", "DONE"].includes(job.status)));
    return jobs.filter(matches).sort(compareQueue);
  }, [jobs, statusFilter, quickFilter, conflicts]);
  // Keep the selection across reloads within this tab and session only.
  useEffect(() => {
    if (isDemoMode || isCheckingSession) return;
    const dwapSelection = isUnlocked && selectedJob
      ? { requestId: selectedJob.requestId, filter: statusFilter, expiresAt: session.expiresAt }
      : null;
    window.history.replaceState({ ...window.history.state, dwapSelection }, "");
  }, [isCheckingSession, isUnlocked, selectedJob, session.expiresAt, statusFilter]);

  const stats = useMemo(() => calculateJobMetrics(jobs), [jobs]);
  const toggleQuick = (name) => setQuickFilter((current) => (current === name ? "" : name));
  const QUICK_FILTERS = [["new", "New requests"], ["awaiting", "Awaiting deposit"], ["deposit", "Deposits due"], ["today", "Jobs today"], ["conflict", "Conflicts"]];
  const quickLabel = Object.fromEntries(QUICK_FILTERS)[quickFilter];

  const todayJobs = useMemo(() => jobs.filter((job) => isScheduledToday(job)), [jobs]);
  const todayStats = useMemo(() => calculateTodayMetrics(jobs), [jobs]);

  const actions = useJobActions({
    session, store, selectedJob, jobs, draft: quoteDraft, getDraft: () => draftRef.current, confirm, demo: isDemoMode,
    onOutcome: (message) => { setOutcome(message); setKeptId(selectedRequestId); }, onClosed: () => setStatusFilter("closed"),
  });
  const { isSaving, actionError } = actions;
  const draftRef = useRef(quoteDraft);
  useLayoutEffect(() => { draftRef.current = quoteDraft; }, [quoteDraft]);
  const loginError = session.loginError;

  async function handleLogout() {
    if (isSaving || !await allowDiscard()) return;
    try {
      await session.signOut();
    } catch (error) {
      actions.setError(error.message, "Signing out did not finish");
    }
  }

  const feedback = useSaveFeedback(isSaving, actionError, isUnlocked && !isLoading, selectedJob);

  const visibleJobs = useMemo(() => {
    return filteredJobs.filter((job) => matchesSearch(job, search));
  }, [filteredJobs, search]);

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
    details: selectedJob ? bookingLines(selectedJob) : [["Request ID", selectedRequestId]],
    will: ["Discard the changes you have not saved"],
    willNot: ["Change the saved booking"],
    confirmLabel: "Discard edits",
  }));
  // True once nothing unsaved is left, either because there was nothing or because the operator discarded it.
  const discardEdits = useStableCallback(async () => {
    if (!isDraftDirty) return true;
    if (!await allowDiscard()) return false;
    draftState.reset();
    actions.clearError();
    return true;
  });

  async function handleDemoReset() {
    if (isSaving || !await allowDiscard()) return;
    resetDemo();
    setOutcome("");
    setIsFocused(false);
    setActiveTab("overview");
    actions.clearError();
    setStatusFilter("active");
    setSearch("");
    selection.clear();
    setMobileView("list");
    refresh();
  }

  const selectJob = useStableCallback(async (requestId, destination = "operations", card) => {
    if (!requestId || isSaving || isLoading || dataError || !selectBooking(jobs, requestId)) return false;
    if (requestId !== selectedRequestId && !await allowDiscard()) return false;
    const mobile = destination === "operations" && window.matchMedia("(max-width: 45em)").matches;
    const apply = () => {
      if (requestId !== selectedRequestId) {
        actions.clearError();
        setOutcome("");
      }
      if (!filteredJobs.some((job) => job.requestId === requestId)) setStatusFilter("all");
      if (!visibleJobs.some((job) => job.requestId === requestId)) setSearch("");
      selection.select(requestId);
      setViewRaw(destination);
      if (mobile) setMobileView("detail");
    };
    if (mobile) await openBooking(card, apply);
    else apply();
    return true;
  });

  function backToBookings() {
    setOutcome("");
    setMobileView("list");
    setIsFocused(false);
    window.requestAnimationFrame(() => {
      const target = document.querySelector(".job-card[aria-current]") || searchRef.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "center", behavior: "instant" });
    });
  }

  // The palette closes over whatever had focus, so put the reader at the booking they asked for.
  async function openFromPalette(requestId) {
    if (await selectJob(requestId)) window.requestAnimationFrame(() => window.requestAnimationFrame(() => document.querySelector(".detail-panel h2")?.focus({ preventScroll: true })));
  }

  // Back and Forward. Unsaved edits stay with the booking, because moving between places never changes which one is open.
  const isHere = isUnlocked && !isCheckingSession;
  usePlace(isHere, {
    view,
    ...(view === "operations" && mobileView === "detail" ? { booking: true } : {}),
    ...(view === "week" && weekDay ? { day: weekDay } : {}),
    ...(view === "pipeline" && drawerOpen ? { booking: true } : {}),
  }, (place) => {
    const leavingBooking = view === "operations" && mobileView === "detail" && place.view === "operations" && !place.booking;
    if (leavingBooking) { backToBookings(); return; }
    setViewRaw(place.view);
    setIsFocused(false);
    setWeekDay(place.view === "week" ? place.day || null : null);
    setDrawerOpen(place.view === "pipeline" && Boolean(place.booking));
    setMobileView(place.view === "operations" && place.booking ? "detail" : "list");
    if (place.view !== view) window.requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: "instant" }));
  });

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
      if (key === "?") openHelp();
      else if (key === "r" && !isLoading && !isSaving) refresh();
      else if (viewRef.current !== "operations") return;
      else if (key === "f" && visibleJobs.includes(selectedJob)) toggleFocus();
      else if (key === "/" && !isFocused) searchRef.current?.focus();
      else if (/^[1-9]$/.test(key) && Number(key) <= JOB_TABS.length) setActiveTab(JOB_TABS[Number(key) - 1][0]);
      else if ((key === "j" || key === "k") && visibleJobs.length && !isSaving) {
        const index = visibleJobs.findIndex((job) => job.requestId === selectedJob?.requestId);
        const next = visibleJobs[Math.min(Math.max(index + (key === "j" ? 1 : -1), 0), visibleJobs.length - 1)];
        if (next) selectJob(next.requestId);
      } else return;
      event.preventDefault();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isUnlocked, shortcutsOn, isLoading, isSaving, isFocused, selectedJob, visibleJobs, toggleFocus, selectJob, refresh, openHelp]);

  // Ctrl/Cmd+K toggles the jump palette once the dashboard is unlocked.
  useJumpShortcut(isUnlocked, useCallback(() => setPaletteOpen((value) => !value), []));

  const boardRef = useRef(null);
  const boardHeight = useRef(0);
  useLayoutEffect(() => { if (boardRef.current?.offsetHeight) boardHeight.current = boardRef.current.offsetHeight; });

  const goHome = useCallback(() => window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" }), []);
  const setView = useCallback((next, fromPalette = false) => {
    withTransition(() => {
      if (viewRef.current === next && next === "operations") goHome();
      else window.scrollTo({ top: 0 });
      setViewRaw(next);
      setIsFocused(false);
      setWeekDay(null);
      setDrawerOpen(false);
      if (fromPalette) window.requestAnimationFrame(() => document.getElementById("page-start")?.focus({ preventScroll: true }));
      setMobileView("list");
    });
  }, [goHome]);
  // Actions the palette offers beyond jumping. They navigate or reload; none of them writes a record.
  const paletteCommands = useMemo(() => [
    ...(!isSaving && !isLoading ? [{ id: "refresh", label: "Refresh jobs", hint: "R", run: () => refresh() }] : []),
    ...(view === "operations" && visibleJobs.includes(selectedJob) ? [{ id: "focus", label: isFocused ? "Leave focus mode" : "Open focus mode", hint: "F", run: toggleFocus }] : []),
    ...(view === "operations" && !isFocused && mobileView === "list" ? [{ id: "search", label: "Search bookings", hint: "/", run: () => window.requestAnimationFrame(() => searchRef.current?.focus()) }] : []),
    ...WORKSPACES.map((page) => ({ id: `page-${page.id}`, kind: "page", label: `Go to ${page.name}`, hint: `G ${page.name[0]}`, run: () => setView(page.id, true) })),
    { id: "help", label: "How this works and shortcuts", hint: "?", run: () => window.requestAnimationFrame(openHelp) },
  ], [selectedJob, isFocused, toggleFocus, isSaving, isLoading, view, visibleJobs, mobileView, refresh, openHelp, setView]);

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
    onQuoteChange: useStableCallback(draftState.change),
    onSendDeposit: useStableCallback(() => actions.sendDeposit()),
    onVerifyDeposit: useStableCallback((paymentId) => actions.verifyDeposit(paymentId)),
    onBillingAction: useStableCallback((action, invoiceId) => actions.billing(action, invoiceId)),
    onCommunicationAction: useStableCallback((payload) => actions.communication(payload)),
    onTerminalAction: useStableCallback((action, code, note) => actions.terminal(action, code, note)),
    onSave: useStableCallback((confirmSave) => actions.save(confirmSave)),
    onConfirm: useStableCallback(() => actions.confirmBooking()),
    onComplete: useStableCallback(() => actions.completeJob()),
  };


  // When an action settles, return focus to where the operator was working instead of the page body.
  const wasSaving = useRef(false);
  useEffect(() => {
    if (wasSaving.current && !isSaving) restoreFocusAfterAction();
    if (!wasSaving.current && isSaving) setOutcome(""); // the last result may no longer be true
    wasSaving.current = isSaving;
  }, [isSaving]);

  const owed = useMemo(() => summarise(jobs).outstanding, [jobs]);
  const operatorValue = useMemo(() => session.operator ?? { role: isDemoMode ? "admin" : "operator", name: "" }, [session.operator]);

  if (isCheckingSession) {
    return <LoginGate isCheckingSession />;
  }

  if (!isUnlocked) {
    return <LoginGate onUnlock={session.signIn} errorMessage={loginError} />;
  }

  const partial = malformedCount > 0 || identityIssueCount > 0;
  const available = !isLoading && !dataError;
  const complete = available && !partial;
  const loadProps = {
    isLoading, dataError: dataError || (partial ? "Some rows could not be read. Resolve the data warnings before using this workspace." : ""),
    onRetry: () => refresh(),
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
  const hiddenBySearch = view === "operations" && selectedJob?.requestId !== keptId && Boolean(query) && Boolean(selectedJob) && !visibleJobs.some((job) => job.requestId === selectedJob.requestId);
  const selectionUnavailable = selectedRequestId && !selectedJob && !isLoading && !dataError;
  const hiddenByFilter = view === "operations" && showDetail && !filteredJobs.includes(selectedJob) && selectedJob.requestId !== keptId;
  // The open booking's own bar reports what happened. The floating message is only for when that bar is not on the page.
  const barInView = showDetail && !hiddenByFilter && !hiddenBySearch && (view === "operations" || (view === "pipeline" && drawerOpen));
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
            onToggleFocus={view === "operations" ? toggleFocus : undefined}
            saveState={saveState}
            shortcutsOn={shortcutsOn}
            actionError={actionError}
            isDirty={isDraftDirty}
            onDiscard={discardEdits}
            outcome={outcome}
          />
  ) : null;

  return (
    <OperatorContext.Provider value={operatorValue}>
    <main data-view={view} className={`app-shell${focused ? " is-focused" : ""}${view !== "operations" ? " app-shell--page" : ""}${mobileView === "detail" ? " app-shell--detail" : ""}`}>
      <a className="skip-link" href="#page-start" onClick={(e) => { e.preventDefault(); document.getElementById("page-start")?.focus(); }}>Skip to content</a>
      <AppHeader
        dock={<Dock variant="header" current={view} onSelect={(id) => setView(id)} shortcutsOn={shortcutsOn} />}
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
        onRefresh={() => refresh()}
        isRefreshDisabled={isLoading || isSaving}
        onSignOut={isDemoMode ? null : handleLogout}
        identity={isDemoMode ? null : session.operator}
        shortcutsOn={shortcutsOn}
        onToggleShortcuts={() => setShortcutsOn((on) => !on)}
        onOpenPalette={() => setPaletteOpen(true)}
        onOpenHelp={openHelp}
      />
      <span id="page-start" tabIndex={-1} />
      {isLoading && ["operations", "week", "dispatch"].includes(view) ? <p className="nextup ink" aria-hidden="true"><i className="ghost ghost--line" /></p> : null}
      {!complete || view === "pipeline" || view === "finances" ? null : <NextUp jobs={jobs} onOpen={openInOperations} skipToday={view === "operations"} />}
      <div className={`scan ink${isLoading || isSaving ? " scan--on" : ""}`} aria-hidden="true" />

      <CommandPalette open={paletteOpen} jobs={available ? jobs : []} commands={paletteCommands} onClose={() => setPaletteOpen(false)} onSelectJob={openFromPalette} onTab={(tab) => { setActiveTab(tab); if (selectedJob) openFromPalette(selectedJob.requestId); }} />
      <HelpDialog open={helpOpen} onClose={closeHelp} shortcutsOn={shortcutsOn} />
      <div className="dashboard-notices ink">
        {malformedCount ? <p role="alert">Partial list. Changes are disabled. Skipped {malformedCount} malformed booking record{malformedCount === 1 ? "" : "s"}; check the source sheet mapping.</p> : null}
        {identityIssueCount ? <p role="alert">Skipped {identityIssueCount} Sheet row{identityIssueCount === 1 ? "" : "s"} with missing, conflicting or invalid data. Review the original workbook rows, then refresh to enable changes.</p> : null}
        {actionError ? <p role="alert"><strong>{actions.failedStep}:</strong> {actionError}</p> : null}
        {outcome && !barInView ? <p className="notice--verified" role="status"><span className="notice__text"><Icon name="check" size={16} />{outcome}</span> <button type="button" className="button button--ghost" onClick={() => setOutcome("")}>Dismiss</button></p>
          : !outcome && feedback.state === "success" && saveState === "idle" ? <p className="notice--verified" role="status">Saved and verified for {feedback.name}.</p> : null}
      </div>

      {/* The board keeps its place while the list loads, so nothing below it jumps when the numbers arrive. */}
      {isLoading && view === "operations" ? <section className="overview overview--loading ink" aria-hidden="true" data-mobile={mobileView} style={{ minHeight: boardHeight.current || undefined }}>
        <div className="stats-grid">{["Jobs today", "New requests", "Deposits due", "To collect today"].map((label) => <article key={label} className="stat-card"><div className="stat-card__button"><span className="stat-card__label">{label}</span><strong className="stat-card__value"><i className="ghost" /></strong></div></article>)}</div>
        <div className="today-strip today-strip--loading" />
      </section> : null}
      {complete && <section ref={boardRef} className="overview ink" aria-label="Today" data-mobile={mobileView} hidden={view !== "operations"}>
        <div className="stats-grid">
          <StatCard label="Jobs today" value={<AnimatedNumber value={todayStats.jobsToday} />} helper="Confirmed or done today" pressed={quickFilter === "today"} onToggle={() => toggleQuick("today")} />
          <StatCard label="New requests" value={<AnimatedNumber value={stats.pending} />} helper="Needs quote and deposit" accent={stats.pending ? "gold" : ""} pressed={quickFilter === "new"} onToggle={() => toggleQuick("new")} />
          <StatCard label="Deposits due" value={<AnimatedNumber value={todayStats.depositUnpaid} />} helper="Deposit not yet verified or marked" accent={todayStats.depositUnpaid ? "gold" : ""} pressed={quickFilter === "deposit"} onToggle={() => toggleQuick("deposit")} />
          <StatCard label="To collect today" value={<AnimatedNumber value={todayStats.collectToday} format={formatCurrency} />} helper="Balance on today's jobs" pressed={quickFilter === "today"} onToggle={() => toggleQuick("today")} />
        </div>
        <TodayStrip jobs={todayJobs} selectedRequestId={selectedJob?.requestId} onSelect={selectFromStrip} conflicts={conflicts} />
      </section>}

      <PageBoundary resetKey={view}>
      <Suspense fallback={<p className="page-loading" role="status">Loading…</p>}>
      {view === "week" ? <WeekPage jobs={jobs} day={weekDay} onDay={setWeekDay} anchor={weekAnchor} onAnchor={setWeekAnchor} onOpenJob={openInOperations} {...loadProps} /> : null}
      {view === "dispatch" ? <DispatchPage jobs={jobs} onOpenJob={openInOperations} {...loadProps} /> : null}
      {view === "finances" ? <FinancesPage jobs={jobs} onOpenJob={openInOperations} {...loadProps} isDemo={isDemoMode} /> : null}
      {view === "pipeline" ? <PipelinePage jobs={jobs} open={drawerOpen} onOpenChange={setDrawerOpen} selectedRequestId={selectedJob?.requestId} onSelect={(id) => selectJob(id, "pipeline")} detail={detailEl} onOpenJob={openInOperations} {...loadProps} /> : null}
      </Suspense>
      </PageBoundary>

      {view === "operations" && <section className="dashboard-grid" data-mobile={showDetail ? mobileView : "list"}>
        <section className="list-panel" aria-label="Bookings list">
          <div className="panel-heading">
            <div>
              <h2>Bookings</h2>
            </div>
            <span>{visibleJobs.length} {visibleJobs.length === 1 ? "booking" : "bookings"}</span>
          </div>

          <label className="search" data-key={shortcutsOn ? "/" : undefined}>
            <Icon name="search" size={16} />
            <span className="visually-hidden">Search bookings</span>
            <input ref={searchRef} type="search" placeholder="Search bookings" value={search} onChange={(event) => { setKeptId(""); setSearch(event.target.value); }}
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
            {!isLoading && dataError ? <div role="alert"><p>Jobs could not be loaded: {dataError}</p><button type="button" className="button button--secondary" onClick={() => refresh()}>Retry</button></div> : null}
            {complete && filteredJobs.length === 0 ? (
              <p role="status">{jobs.length ? "No bookings match this filter." : <>No bookings yet. New requests appear here as customers submit them, starting under “Needs a quote”. Want to look around first? <a href="?demo=1">Open the sample data</a>.</>}</p>
            ) : null}
            {!isLoading && !dataError && filteredJobs.length > 0 && visibleJobs.length === 0 ? <p role="status">No bookings match this search.</p> : null}
            {complete && statusFilter === "active" && !quickFilter && !search && jobs.length > 0 && !jobs.some((job) => ["NEW", "DEPOSIT_SENT"].includes(job.status))
              ? <p className="queue-clear" role="status"><Icon name="check" size={14} /> Nothing is waiting on a quote or a deposit.</p> : null}
            {!isLoading && !dataError ? <QueueList jobs={visibleJobs} selectedRequestId={selectedJob?.requestId} onSelect={selectJob} conflicts={conflicts} /> : null}
          </div>
          {complete ? <button type="button" className="button button--ghost queue-help" onClick={openHelp}>How this works</button> : null}
        </section>

        {available ? detailEl : null}
      </section>}
      <Dock variant="float" current={view} onSelect={(id) => setView(id)} showLabels />
    </main>
    </OperatorContext.Provider>
  );
}
