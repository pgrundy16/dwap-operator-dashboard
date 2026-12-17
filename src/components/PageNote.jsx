// The one-line message under a page header: loading, load error, empty result or plain information.
// kind decides the live-region role so every page announces the same way.
const ROLE = { loading: "status", error: "alert" };

export function PageNote({ kind = "info", children }) {
  const cls = `page-note${kind === "empty" ? " page-note--empty" : ""}`;
  return <p className={cls} role={ROLE[kind]}>{children}</p>;
}

export function LoadingNote() { return <PageNote kind="loading">Loading jobs…</PageNote>; }
