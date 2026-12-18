// @ts-check
import { object } from "../contracts/scalars.js";
import { createHmac, timingSafeEqual } from "node:crypto";
import { noStore } from "../server/auth.js";
import { dispatchScript, validAppsScriptUrl } from "../server/appsScript.js";
import { failureFamily, opRef, startTrace } from "../server/telemetry.js";

// Square signs the exact bytes; never let the platform parse/re-serialize them.
export const config = { api: { bodyParser: false } };
const MAX_BYTES = 256 * 1024;
const ID = /^[A-Za-z0-9_:-]{1,192}$/;
const EVENTS = new Set([
  "invoice.created", "invoice.updated", "invoice.published", "invoice.payment_made", "invoice.refunded", "invoice.canceled", "invoice.scheduled_charge_failed",
  "payment.created", "payment.updated", "refund.created", "refund.updated",
]);

/** @param {unknown} value */
function notificationUrl(value) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.hash || url.pathname !== "/api/square-webhook") return null;
    // Protected Vercel Previews can authorize third-party webhooks via this one query parameter.
    // Keep the original subscription URL byte-for-byte for Square's HMAC.
    if (url.search && !/^\?x-vercel-protection-bypass=[A-Za-z0-9_-]+$/.test(url.search)) return null;
    return value;
  } catch { return null; }
}

/** @param {import("../server/http.js").Request} req @param {import("../server/http.js").Response} res */
export default async function handler(req, res) {
  noStore(res);
  // Provider-compatible: the body is unchanged; the reference travels only in a response header and in logs.
  const trace = startTrace(res, "webhook", "squareWebhook");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    trace.event("request", "denied", "METHOD_UNSUPPORTED");
    return res.status(405).json({ ok: false, error: "Method not allowed." });
  }
  const settings = {
    url: validAppsScriptUrl(process.env.DASHBOARD_APPS_SCRIPT_URL),
    token: process.env.SQUARE_WEBHOOK_TOKEN,
    signatureKey: process.env.SQUARE_WEBHOOK_SIGNATURE_KEY,
    notificationUrl: notificationUrl(process.env.SQUARE_WEBHOOK_NOTIFICATION_URL),
    merchantId: process.env.SQUARE_SANDBOX_MERCHANT_ID,
  };
  if (process.env.SQUARE_ENVIRONMENT !== "sandbox" || !settings.url || !settings.token || settings.token.length < 32 || settings.token === process.env.DASHBOARD_API_TOKEN || !settings.signatureKey || !settings.notificationUrl || !settings.merchantId) {
    trace.event("config", "failed", "NOT_CONFIGURED", { provider: "square" });
    return res.status(503).json({ ok: false, error: "Square webhook is not configured." });
  }
  const signature = req.headers["x-square-hmacsha256-signature"];
  if (typeof signature !== "string" || !/^[A-Za-z0-9+/]{43}=$/.test(signature)) {
    trace.event("signature", "denied", "SIGNATURE_INVALID", { provider: "square" });
    return res.status(403).json({ ok: false, error: "Invalid Square signature." });
  }
  let raw;
  try {
    const chunks = [];
    let length = 0;
    for await (const chunk of req) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      length += bytes.length;
      if (length > MAX_BYTES) { trace.event("request", "denied", "BODY_TOO_LARGE", { provider: "square" }); return res.status(413).json({ ok: false, error: "Request body is too large." }); }
      chunks.push(bytes);
    }
    raw = Buffer.concat(chunks);
  } catch { return res.status(400).json({ ok: false, error: "Invalid request body." }); }
  const expected = createHmac("sha256", settings.signatureKey).update(settings.notificationUrl).update(raw).digest();
  const received = Buffer.from(signature, "base64");
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
    trace.event("signature", "denied", "SIGNATURE_INVALID", { provider: "square" });
    return res.status(403).json({ ok: false, error: "Invalid Square signature." });
  }
  /** @type {unknown} */
  let event;
  try { event = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw)); }
  catch { return res.status(400).json({ ok: false, error: "Invalid JSON event." }); }
  if (!object(event) || event.merchant_id !== settings.merchantId || typeof event.event_id !== "string" || !ID.test(event.event_id)) {
    trace.event("signature", "denied", "EVENT_REJECTED", { provider: "square" });
    return res.status(403).json({ ok: false, error: "Square event was rejected." });
  }
  if (typeof event.type !== "string" || !/^[a-z][a-z0-9_.]{1,127}$/.test(event.type)) return res.status(400).json({ ok: false, error: "Invalid event type." });
  if (!EVENTS.has(event.type)) { trace.event("request", "ignored", "EVENT_IGNORED", { provider: "square", disposition: "ignored" }); return res.status(200).json({ ok: true, ignored: true }); }
  const resourceType = event.type.split(".")[0];
  // Refund notifications name the object payment_refund; use the signed data ID.
  const resourceId = object(event.data) ? event.data.id : null;
  if (typeof resourceId !== "string" || !ID.test(resourceId)) return res.status(400).json({ ok: false, error: "Invalid resource ID." });
  // Joins the delivery to the Script log without exposing the provider event ID or resource ID (keyed one-way reference).
  const delivery = opRef("webhook-event", event.event_id);
  trace.event("forward", "started", "OK", { provider: "script", attempt: 1, budgetMs: 8000, ...(delivery ? { opRef: delivery } : {}) });
  try {
    // Square waits only a few seconds. Answer inside that window with a retryable status instead of holding the delivery open;
    // the signed event is only acknowledged after the Script has re-read the provider and verified durable evidence.
    const result = await dispatchScript(settings.url, JSON.stringify({
      action: "squareWebhook", token: settings.token, eventId: event.event_id, resourceType, resourceId, correlationId: trace.id,
    }), { timeoutMs: 8000 });
    if (!object(result)) throw Error("Invalid response");
    const processed = result.processed === true && (result.duplicate === undefined || result.duplicate === true) && result.ignored === undefined;
    const ignored = result?.processed === false && result.ignored === "unlinkedRefund" && resourceType === "refund" && result.duplicate === undefined;
    if (result?.ok !== true || (!processed && !ignored)) throw Error("reconciliation");
    trace.event("response", processed && result.duplicate === true ? "duplicate" : ignored ? "ignored" : "ok", "OK", { provider: "script", statusFamily: "2xx", disposition: processed && result.duplicate === true ? "duplicate" : ignored ? "ignored" : "reconciled", ...(delivery ? { opRef: delivery } : {}) });
    return res.status(200).json({ ok: true });
  } catch (error) {
    trace.event("response", "pending", "RECONCILIATION_PENDING", { provider: "script", statusFamily: error instanceof Error && error.message === "reconciliation" ? "2xx" : failureFamily(error), disposition: "pending", ...(delivery ? { opRef: delivery } : {}) });
    // Acknowledge only after the durable readback; Square can retry failures.
    res.setHeader("Retry-After", "30");
    return res.status(503).json({ ok: false, error: "Reconciliation unavailable; retry delivery." });
  }
}
