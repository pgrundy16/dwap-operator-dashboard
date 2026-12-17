// @ts-check
import { command, object } from "../../contracts/scalars.js";
import { decodeList, decodeJob } from "../../contracts/jobs.js";
import { demoBackend } from "./demoBackend.js";

/** @param {string} url @param {RequestInit} [options] */
async function request(url, options = {}) {
  let response;
  try {
    response = await fetch(url, {
      credentials: "same-origin",
      cache: "no-store",
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {}),
      },
    });
  } catch {
    // fetch rejects with a bare TypeError ("Failed to fetch") when the network is down or the server is unreachable.
    throw Object.assign(new Error("Could not reach the server. Check your connection and try again."), { status: 0 });
  }

  /** @type {unknown} */
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !object(data) || data.ok !== true || data.version !== undefined) {
    throw Object.assign(new Error((object(data) && typeof data.error === "string" && data.error) || `Request failed (${response.status})`), { status: response.status });
  }
  return data;
}

export async function getSession() {
  const data = await request("/api/session");
  if (data.authenticated === false && data.expiresAt === null) return { authenticated: false, expiresAt: null };
  if (data.authenticated !== true || !futureExpiry(data.expiresAt)) throw Error("Invalid session response.");
  return { authenticated: true, expiresAt: data.expiresAt };
}

// M6 cookies and the existing countdown use epoch seconds.
/** @param {unknown} value @returns {value is number} */
function futureExpiry(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value > Date.now() / 1000 && value < 10000000000;
}

/** @param {string} passphrase */
export async function login(passphrase) {
  const data = await request("/api/session", {
    method: "POST",
    body: JSON.stringify({ passphrase }),
  });
  if (!futureExpiry(data.expiresAt) || data.authenticated === false) throw Error("Invalid session response.");
  return { ok: true, expiresAt: data.expiresAt };
}

export async function logout() {
  await request("/api/session", { method: "DELETE" });
}

// ?demo=1 never touches the network: reads and actions run against an in-memory copy of the synthetic records.
const isDemo = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("demo") === "1";

export async function fetchJobs() {
  const data = isDemo ? await demoBackend().list() : await request("/api/jobs");
  const result = decodeList(data);
  if (!result) throw Error("The job service returned an invalid jobs list.");
  return result;
}

/** @param {import("../../contracts/domain.js").Command["action"]} action @param {unknown} payload */
async function postAction(action, payload) {
  if (!object(payload) || Object.hasOwn(payload, "action")) throw Error("Invalid booking action or fields.");
  const body = { ...payload, action };
  if (!command(body)) throw Error("Invalid booking action or fields.");
  const raw = isDemo ? await demoBackend().act(action, payload) :
    (await request("/api/jobs", { method: "POST", body: JSON.stringify(body) })).job;
  const job = decodeJob(raw);
  if (!job || job.requestId !== payload.requestId || (payload.jobId && job.jobId !== payload.jobId)) {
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
