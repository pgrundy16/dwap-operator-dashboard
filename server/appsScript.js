// @ts-check
/** @param {unknown} value */
export function validAppsScriptUrl(value) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      url.hostname === "script.google.com" &&
      url.port === "" &&
      url.username === "" &&
      url.password === "" &&
      url.search === "" &&
      url.hash === "" &&
      /^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url.pathname)
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/** One bounded POST. No retry here: a write whose outcome is unknown must be reconciled by an operator, never replayed.
 * @param {string} url @param {string} body @param {{ timeoutMs?: number }} [options] @returns {Promise<unknown>} */
export async function dispatchScript(url, body, options = {}) {
  if (!validAppsScriptUrl(url) || Buffer.byteLength(body) > 16384) throw Error("Invalid dispatch");
  const signal = AbortSignal.timeout(Math.min(25000, Math.max(1000, options.timeoutMs ?? 15000)));
  let response = await fetch(url, {
    method: "POST", headers: { Accept: "application/json", "Content-Type": "text/plain;charset=utf-8" },
    body, redirect: "manual", signal,
  });
  // ContentService redirects to a single-use read URL. Never forward the POST body.
  if (response.status === 302 || response.status === 303) {
    const target = new URL(response.headers.get("location") || "");
    if (target.origin !== "https://script.googleusercontent.com" || target.username || target.password ||
        target.pathname !== "/macros/echo" || target.hash) throw Error("Invalid redirect");
    response = await fetch(target, { method: "GET", redirect: "error", signal });
  }
  if (!response.ok) throw Error("Upstream failure");
  if (!response.body) return response.json();
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const next = await reader.read();
    if (next.done) break;
    total += next.value.byteLength;
    if (total > 4 * 1024 * 1024) {
      await reader.cancel();
      throw Error("Response too large");
    }
    chunks.push(next.value);
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
}
