// @ts-check
// Browser fault reporting (docs/m6.5/OBSERVABILITY.md). Sends only a closed kind, a coarse error class and the same 8-hex reference the operator sees.
// Never a message, stack, URL, form value, console output or record text. Same origin only, disabled in demo, no retry, no recursion, no replay.
const CLASSES = ["Error", "TypeError", "RangeError", "SyntaxError", "ReferenceError", "TimeoutError", "AbortError"];
let sending = false;
let sent = 0;

/** @param {"render" | "unhandled" | "rejection" | "transport" | "decode"} kind @param {unknown} error @param {string} [ref] */
export function reportFault(kind, error, ref) {
  if (typeof window === "undefined" || sending || sent >= 5) return;
  if (new URLSearchParams(window.location.search).get("demo") === "1") return;
  sending = true;
  sent += 1;
  const name = error instanceof Error && CLASSES.includes(error.name) ? error.name : undefined;
  const body = JSON.stringify({ kind, ...(name ? { name } : {}), ...(ref && /^[0-9a-f]{8}$/.test(ref) ? { ref } : {}) });
  try {
    fetch("/api/report", { method: "POST", credentials: "same-origin", keepalive: true, headers: { "Content-Type": "application/json" }, body, signal: AbortSignal.timeout(3000) })
      .catch(() => undefined).finally(() => { sending = false; });
  } catch { sending = false; }
}

export function installFaultReporting() {
  if (typeof window === "undefined") return;
  window.addEventListener("error", event => reportFault("unhandled", event.error));
  window.addEventListener("unhandledrejection", event => reportFault("rejection", event.reason));
}

export const _test = { reset() { sending = false; sent = 0; } };
