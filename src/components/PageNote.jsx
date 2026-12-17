// The one-line message under a page header: loading, load error, empty result or plain information.
// kind decides the live-region role so every page announces the same way.
const ROLE = { loading: "status", error: "alert" };

export function PageNote({ kind = "info", children }) {
  const cls = `page-note${kind === "empty" ? " page-note--empty" : ""}`;
  return <p className={cls} role={ROLE[kind]}>{children}</p>;
}

export function LoadingNote() { return <PageNote kind="loading">Loading jobs…</PageNote>; }

export function BookingLoadState({ isLoading, dataError, onRetry }) {
  if (isLoading) return <LoadingNote />;
  return (
    <div className="booking-load-error" role="alert">
      <p>Bookings unavailable. {dataError}</p>
      <button type="button" className="button button--secondary" onClick={onRetry}>Retry</button>
    </div>
  );
}
