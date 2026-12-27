// @ts-check
import { command, object } from "../../contracts/scalars.js";
import { decodeList, decodeJob, matchesMutation } from "../../contracts/jobs.js";
import { demoBackend } from "./demoBackend.js";

// Browser deadlines (docs/m6.5/RELIABILITY.md): session probe 5 s, reads 18 s, commands 26 s (the gateway gives Square/communication actions up to 24 s).
const DEADLINES = { session: 5000, read: 18000, command: 26000 };

// When the server gives no reason of its own. A write may have gone through, so it never suggests simply repeating one.
/** @param {number} status @param {string | undefined} method */
function unclearAnswer(status, method) {
  return `The booking service did not answer properly. ${method === "POST" ? "Refresh and check the booking before you repeat this." : "Try again."} If it keeps happening, tell your administrator (code ${status}).`;
}

/** @param {string} url @param {RequestInit & { deadline?: number }} [options] */
async function request(url, options = {}) {
  const { deadline = DEADLINES.read, ...init } = options;
  let response;
  try {
    response = await fetch(url, {
      credentials: "same-origin",
      cache: "no-store",
      signal: AbortSignal.timeout(deadline),
      ...init,
      headers: {
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(init.headers || {}),
      },
    });
  } catch (error) {
    // The request may or may not have reached the server, so a write that ends here is an unknown outcome. Never repeat it automatically.
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    throw Object.assign(new Error(timedOut ? "No answer yet. Check the job before repeating the action." : "Could not reach the server. Check your connection and try again."),
      { status: 0, code: timedOut ? "DEADLINE_EXCEEDED" : "NETWORK_UNAVAILABLE", effect: init.method === "POST" ? "unknown" : "none" });
  }

  /** @type {unknown} */
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !object(data) || data.ok !== true || data.version !== undefined) {
    const known = object(data) ? data : {};
    const reference = typeof known.correlationId === "string" && known.effect === "unknown" ? ` (Reference ${known.correlationId.slice(0, 8)})` : "";
    throw Object.assign(new Error(((typeof known.error === "string" && known.error) || unclearAnswer(response.status, init.method)) + reference), {
      status: response.status,
      ...(typeof known.code === "string" ? { code: known.code } : {}),
      ...(typeof known.next === "string" ? { next: known.next } : {}),
      ...(typeof known.effect === "string" ? { effect: known.effect } : {}),
      ...(typeof known.correlationId === "string" ? { correlationId: known.correlationId } : {}),
    });
  }
  return data;
}

/** @returns {Promise<{ authenticated: false, expiresAt: null } | { authenticated: true, expiresAt: number, operator: { name: string, role: "operator" | "admin" }, stepUpUntil: number }>} */
export async function getSession() {
  const data = await request("/api/session", { deadline: DEADLINES.session });
  if (data.authenticated === false && data.expiresAt === null) return { authenticated: false, expiresAt: null };
  const operator = object(data.operator) ? data.operator : null;
  if (data.authenticated !== true || !futureExpiry(data.expiresAt) || !operator || typeof operator.name !== "string" ||
      (operator.role !== "operator" && operator.role !== "admin") || typeof data.stepUpUntil !== "number") throw Error("Invalid session response.");
  return { authenticated: true, expiresAt: data.expiresAt, operator: { name: operator.name, role: operator.role }, stepUpUntil: data.stepUpUntil };
}

// Session cookies and the countdown use epoch seconds.
/** @param {unknown} value @returns {value is number} */
function futureExpiry(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value > Date.now() / 1000 && value < 10000000000;
}

/** @param {"start" | "stepUp"} action */
async function beginProviderRedirect(action) {
  const data = await request("/api/session", { method: "POST", body: JSON.stringify({ action }), deadline: DEADLINES.session });
  const target = typeof data.redirect === "string" && URL.canParse(data.redirect) ? new URL(data.redirect) : null;
  if (!target || target.protocol !== "https:" || target.username || target.password) throw Error("Invalid sign-in response.");
  window.location.assign(target.href);
}

/** Hosted sign-in with the identity provider. The browser never sees a password, token or provider credential. */
export const startSignIn = () => beginProviderRedirect("start");
/** Fresh multi-factor confirmation for administrator overrides. */
export const startStepUp = () => beginProviderRedirect("stepUp");

export async function logout() {
  await request("/api/session", { method: "DELETE", deadline: DEADLINES.session });
}

// ?demo=1 never touches the network: reads and actions run against an in-memory copy of the synthetic records.
const isDemo = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("demo") === "1";

export async function fetchJobs() {
  const data = isDemo ? await demoBackend().list() : await request("/api/jobs", { deadline: DEADLINES.read });
  const result = decodeList(data, isDemo);
  if (!result) throw Error("The job service returned an invalid jobs list.");
  return result;
}

/** @param {import("../../contracts/domain.js").Command["action"]} action @param {unknown} payload */
async function postAction(action, payload) {
  if (!object(payload) || Object.hasOwn(payload, "action")) throw Error("Invalid booking action or fields.");
  const body = { ...payload, action };
  if (!command(body)) throw Error("Invalid booking action or fields.");
  const raw = isDemo ? await demoBackend().act(action, payload) :
    (await request("/api/jobs", { method: "POST", body: JSON.stringify(body), deadline: DEADLINES.command })).job;
  const job = decodeJob(raw, isDemo);
  if (!job || !matchesMutation(body, job)) {
    throw Error("The server did not return a matching updated job.");
  }
  return job;
}

/** @param {unknown} payload */
export const updateBooking = (payload) => postAction("updateBooking", payload);
/** @param {unknown} payload */
export const sendDeposit = (payload) => postAction("sendDeposit", payload);
/** @param {unknown} payload */
export const verifyDeposit = (payload) => postAction("verifyDeposit", payload);
/** @param {unknown} payload */
export const createBilling = (payload) => postAction("createBilling", payload);
/** @param {unknown} payload */
export const linkBilling = (payload) => postAction("linkBilling", payload);
/** @param {unknown} payload */
export const reconcileBilling = (payload) => postAction("reconcileBilling", payload);
/** @param {unknown} payload */
export const recordCommunication = (payload) => postAction("communication", payload);
/** @param {unknown} payload */
export const markLost = (payload) => postAction("markLost", payload);
/** @param {unknown} payload */
export const cancelBooking = (payload) => postAction("cancelBooking", payload);
/** @param {unknown} payload */
export const correctTerminalReason = (payload) => postAction("correctTerminalReason", payload);
/** @param {unknown} payload */
export const confirmBooking = (payload) => postAction("confirmBooking", payload);
/** @param {unknown} payload */
export const completeJob = (payload) => postAction("completeJob", payload);

export function resetDemo() {
  demoBackend().reset();
}
