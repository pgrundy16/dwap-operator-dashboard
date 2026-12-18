import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import sessionHandler from "./helpers/legacy-session.js";
import jobsHandler from "../api/jobs.js";
import { fetchJobs } from "../src/lib/api.js";
import { formatCurrency, formatDate, formatDateTime, formatJobTime, isPastTorontoDate } from "../src/lib/formatters.js";
import { emailHref, phoneHref } from "../src/lib/contactLinks.js";
import { calculateJobMetrics } from "../src/lib/jobMetrics.js";
import { rebase } from "./helpers/relay.js";

/** The gateway adds a correlation ID to every dispatch; it is verified here and removed before comparing the business payload. */
const strip = ({ correlationId, ...rest }) => { assert.match(correlationId, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/); return rest; };
import { harness } from "./helpers/square-harness.js";

const oldEnv = {
  DASHBOARD_PASSPHRASE: process.env.DASHBOARD_PASSPHRASE,
  DASHBOARD_SESSION_SECRET: process.env.DASHBOARD_SESSION_SECRET,
  DASHBOARD_APPS_SCRIPT_URL: process.env.DASHBOARD_APPS_SCRIPT_URL,
  DASHBOARD_API_TOKEN: process.env.DASHBOARD_API_TOKEN,
};
const originalFetch = globalThis.fetch;

before(() => {
  process.env.DASHBOARD_PASSPHRASE = "synthetic-test-passphrase-only";
  process.env.DASHBOARD_SESSION_SECRET = "synthetic-test-session-key-at-least-32-characters";
  process.env.DASHBOARD_APPS_SCRIPT_URL = "https://script.google.com/macros/s/test-deployment/exec";
  process.env.DASHBOARD_API_TOKEN = "synthetic-test-token-for-api-gateway-only";
});

after(() => {
  for (const [key, value] of Object.entries(oldEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  globalThis.fetch = originalFetch;
});

function response() {
  return {
    headers: {},
    code: 200,
    body: undefined,
    setHeader(key, value) { this.headers[key.toLowerCase()] = value; },
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

/** The gateway adds a signed assertion; its content is verified by the dedicated relay tests. */
function stripAssertion(body) { const { assertion, ...rest } = JSON.parse(body); assert.equal(typeof assertion, "string"); return rest; }

const sameOriginHeaders = { "content-type": "application/json", origin: "https://dashboard.example", host: "dashboard.example" };

test("invoice billing actions enforce session, origin and Request-ID-only payloads", async () => {
  const login = response();
  await sessionHandler({ method: "POST", headers: sameOriginHeaders, body: { passphrase: process.env.DASHBOARD_PASSPHRASE } }, login);
  const cookie = login.headers["set-cookie"].split(";")[0];
  const sent = [];
  globalThis.fetch = async (_url, options) => {
    sent.push(stripAssertion(options.body));
    return Response.json({ ok: true, job: { requestId: "REQ-1", jobId: "J", status: "DEPOSIT_SENT", squareBilling: { schemaVersion: 1, environment: "sandbox", requestId: "REQ-1", invoiceId: "inv:INVOICE-1", status: "UNPAID", checkedAt: "2026-12-17T20:00:00Z", intent: { quoteCents: 10000, depositCents: 1000 } } } });
  };
  for (const action of ["createBilling", "linkBilling", "reconcileBilling"]) {
    const payload = { action, requestId: "REQ-1", ...(action === "linkBilling" ? { invoiceId: "inv:INVOICE-1" } : {}) };
    for (const [headers, body, status] of [
      [sameOriginHeaders, payload, 401],
      [{ ...sameOriginHeaders, cookie, origin: "https://foreign.example" }, payload, 403],
      [{ ...sameOriginHeaders, cookie }, { ...payload, quoteTotal: 1 }, 400],
      [{ ...sameOriginHeaders, cookie }, { ...payload, squareBilling: { balanceOutcome: "VERIFIED" } }, 400],
      [{ ...sameOriginHeaders, cookie }, { ...payload, requestId: undefined, jobId: "JOB-1" }, 400],
    ]) {
      const res = response(); await jobsHandler({ method: "POST", headers, body }, res); assert.equal(res.code, status);
    }
    const before = sent.length;
    const res = response(); await jobsHandler({ method: "POST", headers: { ...sameOriginHeaders, cookie }, body: payload }, res);
    assert.equal(res.code, 200); assert.equal(sent.length, before + 1);
    assert.deepEqual(strip(sent.at(-1)), { ...payload, token: process.env.DASHBOARD_API_TOKEN });
  }
  const internal = response();
  await jobsHandler({ method: "POST", headers: { ...sameOriginHeaders, cookie }, body: { action: "squareWebhook", requestId: "REQ-1" } }, internal);
  assert.equal(internal.code, 400);
});

test("communication approvals reject forged outcomes and require a session and same origin", async () => {
  const login = response();
  await sessionHandler({ method: "POST", headers: sameOriginHeaders, body: { passphrase: process.env.DASHBOARD_PASSPHRASE } }, login);
  const cookie = login.headers["set-cookie"].split(";")[0];
  const sent = [];
  globalThis.fetch = async (_url, options) => {
    sent.push(stripAssertion(options.body));
    return Response.json({ ok: true, job: { requestId: "REQ-1", jobId: "J", status: "CONFIRMED", communications: { history: [{ id: "MSG", status: "PENDING_EXTERNAL", kind: "CONFIRMATION", channel: "EMAIL", language: "fr", approvedAt: "2026-12-17T20:00:00Z" }] } } });
  };
  const body = { action: "communication", requestId: "REQ-1", operation: "approve", kind: "CONFIRMATION", channel: "EMAIL", language: "fr", policyConfirmed: true };
  for (const [headers, payload, expected] of [
    [sameOriginHeaders, body, 401],
    [{ ...sameOriginHeaders, cookie, origin: "https://foreign.example" }, body, 403],
    [{ ...sameOriginHeaders, cookie }, { ...body, deliveryStatus: "SENT" }, 400],
    [{ ...sameOriginHeaders, cookie }, { ...body, recipient: "other@example.com" }, 400],
    [{ ...sameOriginHeaders, cookie }, { ...body, language: "other" }, 400],
    [{ ...sameOriginHeaders, cookie }, { ...body, policyConfirmed: false }, 400],
  ]) {
    const res = response(); await jobsHandler({ method: "POST", headers, body: payload }, res); assert.equal(res.code, expected);
  }
  assert.equal(sent.length, 0);
  const res = response(); await jobsHandler({ method: "POST", headers: { ...sameOriginHeaders, cookie }, body }, res);
  assert.equal(res.code, 200);
  assert.deepEqual(strip(sent[0]), { ...body, token: process.env.DASHBOARD_API_TOKEN });
});

test("terminal actions require session, origin, Request ID and bounded reasons", async () => {
  const login = response();
  await sessionHandler({ method: "POST", headers: sameOriginHeaders, body: { passphrase: process.env.DASHBOARD_PASSPHRASE } }, login);
  const cookie = login.headers["set-cookie"].split(";")[0];
  const sent = [];
  globalThis.fetch = async (_url, options) => {
    sent.push(stripAssertion(options.body));
    return Response.json({ ok: true, job: { requestId: "REQ-1", jobId: "J", status: "LOST", terminalState: { history: [{ target: "LOST", source: "NEW", reasonCode: "PRICE", reasonNote: "Quote declined", correction: false, actor: "authenticated_dashboard_session", at: "2026-12-17T20:00:00Z" }], financialReview: { invoiceReviewRequired: false, refundReviewRequired: false, balanceReviewRequired: false, cardFundsCentsAtTransition: 0, evidenceCheckedAt: "" } } } });
  };
  const body = { action: "markLost", requestId: "REQ-1", reasonCode: "PRICE", reasonNote: "Quote declined" };
  for (const [headers, payload, expected] of [
    [sameOriginHeaders, body, 401],
    [{ ...sameOriginHeaders, cookie, origin: "https://foreign.example" }, body, 403],
    [{ ...sameOriginHeaders, cookie }, { ...body, status: "LOST" }, 400],
    [{ ...sameOriginHeaders, cookie }, { ...body, jobId: "JOB-1" }, 400],
    [{ ...sameOriginHeaders, cookie }, { ...body, reasonCode: "UNKNOWN" }, 400],
    [{ ...sameOriginHeaders, cookie }, { ...body, reasonNote: "x" }, 400],
  ]) {
    const res = response(); await jobsHandler({ method: "POST", headers, body: payload }, res); assert.equal(res.code, expected);
  }
  assert.equal(sent.length, 0);
  const res = response(); await jobsHandler({ method: "POST", headers: { ...sameOriginHeaders, cookie }, body }, res);
  assert.equal(res.code, 200);
  assert.deepEqual(strip(sent[0]), { ...body, token: process.env.DASHBOARD_API_TOKEN });
});

test("Square verification requires session and origin, allowlists facts and proxies only Request ID/payment ID", async () => {
  const login = response();
  await sessionHandler({ method: "POST", headers: sameOriginHeaders, body: { passphrase: process.env.DASHBOARD_PASSPHRASE } }, login);
  const cookie = login.headers["set-cookie"].split(";")[0];
  const body = { action: "verifyDeposit", requestId: "REQ-SYNTHETIC", paymentId: "PAY-SYNTHETIC" };
  const sent = [];
  globalThis.fetch = async (_url, options) => {
    sent.push(stripAssertion(options.body));
    return { ok: true, json: async () => ({ ok: true, job: { requestId: body.requestId, jobId: "J", status: "DEPOSIT_SENT", squareDepositEvidence: { schemaVersion: 1, environment: "sandbox", requestId: body.requestId, paymentId: body.paymentId, currency: "CAD", status: "COMPLETED", outcome: "VERIFIED", squareUpdatedAt: "2026-12-17T20:00:00Z", checkedAt: "2026-12-17T20:01:00Z", amountCents: 1000, refundedCents: 0, expectedDepositCents: 1000 } } }) };
  };
  for (const [headers, payload, expected] of [
    [sameOriginHeaders, body, 401],
    [{ ...sameOriginHeaders, origin: "https://foreign.example", cookie }, body, 403],
    [{ ...sameOriginHeaders, cookie }, { ...body, depositPaid: true }, 400],
    [{ ...sameOriginHeaders, cookie }, { ...body, squareDepositEvidence: { outcome: "VERIFIED" } }, 400],
    [{ ...sameOriginHeaders, cookie }, { ...body, requestId: undefined, jobId: "JOB-1" }, 400],
    [{ ...sameOriginHeaders, cookie }, { ...body, paymentId: 123 }, 400],
    [{ ...sameOriginHeaders, cookie }, { ...body, paymentId: "../payments" }, 400],
  ]) {
    const res = response();
    await jobsHandler({ method: "POST", headers, body: payload }, res);
    assert.equal(res.code, expected);
  }
  assert.equal(sent.length, 0);
  const res = response();
  await jobsHandler({ method: "POST", headers: { ...sameOriginHeaders, cookie }, body }, res);
  assert.equal(res.code, 200);
  assert.deepEqual(sent.map(strip), [{ ...body, token: process.env.DASHBOARD_API_TOKEN }]);
  assert.equal(JSON.stringify(res.body).includes(process.env.DASHBOARD_API_TOKEN), false);
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ ok: false, error: "Square deposit save could not be verified; reload and recheck." }) });
  const uncertain = response();
  await jobsHandler({ method: "POST", headers: { ...sameOriginHeaders, cookie }, body }, uncertain);
  assert.equal(uncertain.code, 409);
  assert.match(uncertain.body.error, /reload and recheck/);
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ ok: false, error: "private-square-token-and-provider-error" }) });
  const privateError = response();
  await jobsHandler({ method: "POST", headers: { ...sameOriginHeaders, cookie }, body }, privateError);
  assert.equal(privateError.code, 502);
  assert.equal(JSON.stringify(privateError.body).includes("private-square"), false);
});

test("job data requires a valid server session", async () => {
  const res = response();
  await jobsHandler({ method: "GET", headers: {} }, res);
  assert.equal(res.code, 401);
  assert.equal(res.headers["cache-control"], "no-store, private");
  assert.equal(JSON.stringify(res.body).includes("customerName"), false);
});

test("login rejects bad credentials and a foreign origin", async () => {
  const bad = response();
  await sessionHandler({ method: "POST", headers: sameOriginHeaders, body: { passphrase: "wrong" } }, bad);
  assert.equal(bad.code, 401);
  assert.equal(bad.headers["set-cookie"], undefined);

  const foreign = response();
  await sessionHandler({ method: "POST", headers: { origin: "https://other.example", host: "dashboard.example" }, body: { passphrase: process.env.DASHBOARD_PASSPHRASE } }, foreign);
  assert.equal(foreign.code, 403);
});

test("signed, HTTP-only session permits proxied reads without revealing token", async () => {
  const login = response();
  await sessionHandler({ method: "POST", headers: sameOriginHeaders, body: { passphrase: process.env.DASHBOARD_PASSPHRASE } }, login);
  assert.equal(login.code, 200);
  assert.match(login.headers["set-cookie"], /HttpOnly/);
  assert.match(login.headers["set-cookie"], /SameSite=Strict/);
  const cookie = login.headers["set-cookie"].split(";")[0];

  let sent;
  globalThis.fetch = async (_url, options) => {
    sent = stripAssertion(options.body);
    return { ok: true, json: async () => ({ ok: true, jobs: [] }) };
  };
  const res = response();
  await jobsHandler({ method: "GET", headers: { cookie } }, res);
  assert.equal(res.code, 200);
  assert.deepEqual(res.body, { ok: true, jobs: [] });
  assert.equal(sent.token, process.env.DASHBOARD_API_TOKEN);
  assert.equal(JSON.stringify(res.body).includes(process.env.DASHBOARD_API_TOKEN), false);
  assert.equal(res.headers["cache-control"], "no-store, private");

  const tampered = response();
  await jobsHandler({ method: "GET", headers: { cookie: cookie + "x" } }, tampered);
  assert.equal(tampered.code, 401);
});

test("writes require same origin and an allowed action", async () => {
  const login = response();
  await sessionHandler({ method: "POST", headers: sameOriginHeaders, body: { passphrase: process.env.DASHBOARD_PASSPHRASE } }, login);
  const cookie = login.headers["set-cookie"].split(";")[0];

  const foreign = response();
  await jobsHandler({ method: "POST", headers: { cookie, origin: "https://other.example", host: "dashboard.example" }, body: { action: "completeJob", jobId: "TEST-1" } }, foreign);
  assert.equal(foreign.code, 403);

  const unsupported = response();
  await jobsHandler({ method: "POST", headers: { ...sameOriginHeaders, cookie }, body: { action: "listJobs", jobId: "TEST-1" } }, unsupported);
  assert.equal(unsupported.code, 400);
});

test("sessions expire server-side and protected jobs access never reaches Apps Script", async () => {
  const originalNow = Date.now;
  let currentTime = 1_800_000_000_000;
  Date.now = () => currentTime;
  try {
    const login = response();
    await sessionHandler({ method: "POST", headers: sameOriginHeaders, body: { passphrase: process.env.DASHBOARD_PASSPHRASE } }, login);
    const cookie = login.headers["set-cookie"].split(";")[0];
    assert.equal(login.body.expiresAt, Math.floor(currentTime / 1000) + 8 * 60 * 60);

    const active = response();
    await sessionHandler({ method: "GET", headers: { cookie } }, active);
    assert.equal(active.body.authenticated, true);
    assert.equal(active.body.expiresAt, login.body.expiresAt);

    currentTime += 8 * 60 * 60 * 1000 + 1000;
    const expired = response();
    await sessionHandler({ method: "GET", headers: { cookie } }, expired);
    assert.equal(expired.body.authenticated, false);
    assert.equal(expired.body.expiresAt, null);
    let upstreamCalls = 0;
    globalThis.fetch = async () => { upstreamCalls++; };
    for (const method of ["GET", "POST"]) {
      const res = response();
      await jobsHandler({ method, headers: { ...sameOriginHeaders, cookie },
        body: { action: "updateBooking", requestId: "REQ-1", operatorNotes: "Synthetic note" } }, res);
      assert.equal(res.code, 401);
    }
    assert.equal(upstreamCalls, 0);
  } finally {
    Date.now = originalNow;
  }
});

test("job writes reject invalid fields before calling Apps Script", async () => {
  const login = response();
  await sessionHandler({ method: "POST", headers: sameOriginHeaders, body: { passphrase: process.env.DASHBOARD_PASSPHRASE } }, login);
  const cookie = login.headers["set-cookie"].split(";")[0];
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    return { ok: true, json: async () => ({ ok: true, job: {} }) };
  };

  const cases = [
    "{",
    [],
    { action: "confirmBooking", jobId: "TEST-1" },
    { action: "confirmBooking", requestId: 123 },
    { action: "confirmBooking", requestId: "REQ-1", jobId: "TEST-1", extra: "unexpected" },
    { action: "sendDeposit", requestId: "REQ-1", jobId: "TEST-1", quoteTotal: "10", depositAmount: 2, balanceDue: 8 },
    { action: "sendDeposit", requestId: "REQ-1", jobId: "TEST-1", quoteTotal: 10, depositAmount: 2, balanceDue: 8, depositLink: "javascript:alert(1)" },
    { action: "sendDeposit", requestId: "REQ-1", jobId: "TEST-1", quoteTotal: 100_000_001, depositAmount: 2, balanceDue: 8 },
    { action: "sendDeposit", requestId: "REQ-1", jobId: "TEST-1", quoteTotal: 10, depositAmount: 2, balanceDue: 8, depositLink: "https://user:password@square.example/pay" },
    { action: "sendDeposit", requestId: "REQ-1", jobId: "TEST-1", quoteTotal: 10, depositAmount: 2, balanceDue: 5 },
    { action: "sendDeposit", requestId: "REQ-1", jobId: "TEST-1", quoteTotal: 10, depositAmount: 12, balanceDue: 0 },
    { action: "completeJob", requestId: "request-1", actualDurationHours: Infinity },
    { action: "confirmBooking", jobId: "\n" },
  ];

  for (const body of cases) {
    const res = response();
    await jobsHandler({ method: "POST", headers: { ...sameOriginHeaders, cookie }, body }, res);
    assert.equal(res.code, 400);
    assert.equal(res.body.ok, false);
  }
  assert.equal(fetchCalls, 0);
});

test("authenticated jobs requests load and refresh around a missing Sheet identity and reject mismatched IDs", async () => {
  for (const sheetName of ["Sheet1", "Jobs"]) {
    const { context, properties, sheets, state } = harness();
    const intakeHeaders = sheets.Sheet1.cells[0];
    intakeHeaders[intakeHeaders.indexOf("status")] = "Status";
    const addedIntake = [...sheets.Sheet1.cells[1]];
    addedIntake[0] = "JOB-2";
    addedIntake[1] = "REQ-2";
    sheets.Sheet1.cells.push(addedIntake);
    const login = response();
    await sessionHandler({ method: "POST", headers: sameOriginHeaders,
      body: { passphrase: process.env.DASHBOARD_PASSPHRASE } }, login);
    const cookie = login.headers["set-cookie"].split(";")[0];
    const headers = { ...sameOriginHeaders, cookie };
    let upstreamCalls = 0;
    const invoke = async (method, body, requestHeaders = headers) => {
      const res = response();
      await jobsHandler({ method, headers: requestHeaders, body }, res);
      return res;
    };
    const appsScriptFetch = async (_url, options) => {
      upstreamCalls++;
      const output = context.doPost({ postData: { contents: JSON.stringify({ ...JSON.parse(rebase(options.body, Date.parse(state.now))), token: properties.DASHBOARD_API_TOKEN }) } });
      return { ok: true, json: async () => JSON.parse(output.text) };
    };
    globalThis.fetch = appsScriptFetch;
    const before = JSON.stringify(sheets);
    const mutation = { action: "updateBooking", requestId: "REQ-2", jobId: "JOB-1", operatorNotes: "Synthetic note" };
    const foreign = await invoke("POST", mutation, { ...headers, origin: "https://foreign.example" });
    assert.equal(foreign.code, 403);
    assert.equal(upstreamCalls, 0);
    const mismatch = await invoke("POST", mutation);
    assert.equal(mismatch.code, 404);
    assert.equal(mismatch.body.error, "Job not found for request.");
    assert.equal(JSON.stringify(sheets), before);

    sheets[sheetName].cells[1][1] = "";
    const broken = JSON.stringify(sheets);
    globalThis.fetch = async (url, options) => {
      if (url !== "/api/jobs") return appsScriptFetch(url, options);
      const res = await invoke("GET");
      return { ok: res.code === 200, status: res.code, json: async () => res.body };
    };
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await fetchJobs();
      assert.ok(result.jobs.some(job => job.requestId === "REQ-2"));
      assert.ok(result.jobs.every(job => job.requestId));
      if (sheetName === "Sheet1") assert.deepEqual(result.jobs.map(job => job.requestId), ["REQ-2"]);
      assert.equal(result.identityIssueCount, sheetName === "Sheet1" ? 2 : 1);
      assert.equal(result.rejectedCount, 0);
    }
    assert.equal((await invoke("POST", { ...mutation, jobId: "JOB-2" })).code, 409);
    assert.equal(JSON.stringify(sheets), broken);
    assert.equal(state.calls.length, 0);

    sheets[sheetName].cells[1][1] = "REQ-1";
    const restored = await fetchJobs();
    assert.equal(restored.identityIssueCount, 0);
    assert.deepEqual(restored.jobs.map(job => job.requestId).sort(), ["REQ-1", "REQ-2"]);
    assert.equal(JSON.stringify(sheets), before);
    globalThis.fetch = appsScriptFetch;
    const edit = await invoke("POST", { ...mutation, jobId: "JOB-2" });
    assert.equal(edit.code, 200, edit.body.error);
    assert.equal(edit.body.job.operatorNotes, "Synthetic note");
  }
});

test("booking updates validate dates, times, amounts, notes and balance state at the gateway", async () => {
  const login = response();
  await sessionHandler({ method: "POST", headers: sameOriginHeaders, body: { passphrase: process.env.DASHBOARD_PASSPHRASE } }, login);
  const cookie = login.headers["set-cookie"].split(";")[0];
  let fetchCalls = 0;
  globalThis.fetch = async (_url, options) => {
    fetchCalls += 1;
    return { ok: true, json: async () => ({ ok: true, job: { ...stripAssertion(options.body), jobId: "J", status: "NEW" } }) };
  };
  const invalid = [
    { preferredDate: "" },
    { preferredDate: "2026-02-30" },
    { preferredTime: "25:00" },
    { preferredTime: "9:30" },
    { quoteTotal: -1 },
    { actualDurationHours: 1001 },
    { actualDurationHours: 0 },
    { actualDurationHours: -1 },
    { estimatedTimeHours: 0 },
    { estimatedTimeHours: 25 },
    { operatorNotes: "bad\u0001note" },
    { balanceCollected: "yes" },
    {},
  ];
  for (const patch of invalid) {
    const res = response();
    await jobsHandler({ method: "POST", headers: { ...sameOriginHeaders, cookie }, body: { action: "updateBooking", requestId: "REQ-1", ...patch } }, res);
    assert.equal(res.code, 400, JSON.stringify(patch));
  }
  assert.equal(fetchCalls, 0);
  const valid = response();
  await jobsHandler({ method: "POST", headers: { ...sameOriginHeaders, cookie }, body: {
    action: "updateBooking", requestId: "REQ-1", preferredDate: "2026-11-12", preferredTime: "09:30",
    quoteTotal: 550, depositAmount: 125, operatorNotes: "Leave side gate clear", actualDurationHours: 2.5, estimatedTimeHours: 3,
    balanceCollected: false,
  } }, valid);
  assert.equal(valid.code, 200);
  assert.equal(fetchCalls, 1);
});

test("job gateway rejects oversized write bodies", async () => {
  const login = response();
  await sessionHandler({ method: "POST", headers: sameOriginHeaders, body: { passphrase: process.env.DASHBOARD_PASSPHRASE } }, login);
  const cookie = login.headers["set-cookie"].split(";")[0];
  const res = response();
  await jobsHandler({
    method: "POST",
    headers: { ...sameOriginHeaders, cookie, "content-length": String(16 * 1024 + 1) },
    body: { action: "confirmBooking", jobId: "TEST-1" },
  }, res);
  assert.equal(res.code, 413);
});

test("gateway rejects non-Apps Script upstream configuration", async () => {
  const login = response();
  await sessionHandler({ method: "POST", headers: sameOriginHeaders, body: { passphrase: process.env.DASHBOARD_PASSPHRASE } }, login);
  const cookie = login.headers["set-cookie"].split(";")[0];
  const originalUrl = process.env.DASHBOARD_APPS_SCRIPT_URL;
  let fetchCalls = 0;
  process.env.DASHBOARD_APPS_SCRIPT_URL = "https://script.google.com:8443/macros/s/test-deployment/exec";
  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error("Unexpected fetch");
  };
  try {
    const res = response();
    await jobsHandler({ method: "GET", headers: { cookie } }, res);
    assert.equal(res.code, 503);
    assert.equal(fetchCalls, 0);
    assert.equal(JSON.stringify(res.body).includes(process.env.DASHBOARD_API_TOKEN), false);
  } finally {
    process.env.DASHBOARD_APPS_SCRIPT_URL = originalUrl;
  }
});

test("job response data is available only to an authenticated session", async () => {
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    return {
      ok: true,
      json: async () => ({ ok: true, jobs: [{ requestId: "R", jobId: "J", status: "NEW", customerName: "Sample Customer", email: "sample@example.com" }] }),
    };
  };

  const denied = response();
  await jobsHandler({ method: "GET", headers: {} }, denied);
  assert.equal(denied.code, 401);
  assert.equal(JSON.stringify(denied.body).includes("Sample Customer"), false);
  assert.equal(fetchCalls, 0);

  const login = response();
  await sessionHandler({ method: "POST", headers: sameOriginHeaders, body: { passphrase: process.env.DASHBOARD_PASSPHRASE } }, login);
  const cookie = login.headers["set-cookie"].split(";")[0];
  const allowed = response();
  await jobsHandler({ method: "GET", headers: { cookie } }, allowed);
  assert.equal(allowed.code, 200);
  assert.equal(allowed.body.jobs[0].customerName, "Sample Customer");
  assert.equal(fetchCalls, 1);
});

test("gateway treats malformed upstream jobs as an upstream failure", async () => {
  const login = response();
  await sessionHandler({ method: "POST", headers: sameOriginHeaders, body: { passphrase: process.env.DASHBOARD_PASSPHRASE } }, login);
  const cookie = login.headers["set-cookie"].split(";")[0];
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ ok: true, jobs: "not-an-array" }) });
  const res = response();
  await jobsHandler({ method: "GET", headers: { cookie } }, res);
  assert.equal(res.code, 502);
  assert.equal(res.body.ok, false);
});

test("gateway exposes actionable calendar rollback errors but masks private upstream failures", async () => {
  const login = response();
  await sessionHandler({ method: "POST", headers: sameOriginHeaders, body: { passphrase: process.env.DASHBOARD_PASSPHRASE } }, login);
  const cookie = login.headers["set-cookie"].split(";")[0];
  const invoke = async (error) => {
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ ok: false, error }) });
    const res = response();
    await jobsHandler({ method: "POST", headers: { ...sameOriginHeaders, cookie }, body: { action: "updateBooking", requestId: "REQ-1", operatorNotes: "safe" } }, res);
    return res;
  };

  const reconciliation = await invoke("Calendar or Sheet update failed and calendar rollback failed; manual reconciliation required.");
  assert.equal(reconciliation.code, 409);
  assert.match(reconciliation.body.error, /manual reconciliation required/);

  const transferRetry = await invoke("Jobs event is saved, but the lead calendar event could not be removed. Retry confirmation to finish the transfer.");
  assert.equal(transferRetry.code, 409);
  assert.match(transferRetry.body.error, /Retry confirmation/);

  const scheduleError = await invoke("The booking Sheet did not preserve the proposed date and time.");
  assert.equal(scheduleError.code, 409);
  assert.match(scheduleError.body.error, /did not preserve/);

  const dstGap = await invoke("Calendar time does not exist in Toronto time (DST gap or invalid date).");
  assert.equal(dstGap.code, 400);
  assert.match(dstGap.body.error, /DST gap/);
  const dstOverlap = await invoke("Calendar time is ambiguous in Toronto time (DST repeated hour).");
  assert.equal(dstOverlap.code, 409);
  assert.match(dstOverlap.body.error, /DST repeated hour/);

  const conflict = await invoke("Square deposit observations conflict. Reconcile manually.");
  assert.equal(conflict.code, 409);
  assert.match(conflict.body.error, /Reconcile manually/);
  const privateFailure = await invoke("Exception: private customer row and secret token");
  assert.equal(privateFailure.code, 502);
  assert.doesNotMatch(privateFailure.body.error, /customer row|secret token/);
});

test("browser job client keeps valid jobs and counts malformed or duplicate records", async () => {
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ ok: true, jobs: [
      { jobId: "JOB-1", requestId: "req-1", status: "new", preferredDate: "2026-11-12", preferredTime: "09:00", serviceDetails: { item: "box" } },
      { jobId: "JOB-2", requestId: "req-1", status: "NEW" },
      { jobId: "JOB-1", requestId: "req-4", status: "new" },
      { jobId: "JOB-3", requestId: "req-3", preferredDate: "not-a-date" },
      null,
    ] }),
  });
  const result = await fetchJobs();
  assert.equal(result.jobs.length, 1);
  assert.equal(result.rejectedCount, 4);
  assert.equal(result.jobs[0].requestId, "req-4");
  assert.equal(result.jobs[0].status, "NEW");
});

test("job dates and timestamps display in America/Toronto", () => {
  assert.match(formatDate("2026-11-12"), /Thu, Nov 12/);
  assert.match(formatJobTime("2026-11-12", "09:00"), /9:00/);
  assert.match(formatDateTime("2026-11-12T14:00:00Z"), /9:00/);
});

test("past-date warning uses Toronto's calendar date rather than the UTC date", () => {
  const instant = new Date("2026-12-02T02:00:00Z"); // Still December 1 in Toronto.
  assert.equal(isPastTorontoDate("2026-11-30", instant), true);
  assert.equal(isPastTorontoDate("2026-12-01", instant), false);
  assert.equal(isPastTorontoDate("2026-12-02", instant), false);
  assert.equal(isPastTorontoDate("", instant), false);
});

test("customer contact actions produce safe mobile tel and mailto links", () => {
  assert.equal(phoneHref("+1 (514) 555-0100"), "tel:+15145550100");
  assert.equal(phoneHref("514-555-0100"), "tel:5145550100");
  assert.equal(phoneHref(""), null);
  assert.equal(phoneHref("abc@example.com"), null);
  assert.equal(phoneHref("123"), null);
  assert.equal(emailHref("sample@example.com"), "mailto:sample@example.com");
  assert.equal(emailHref("bad email@example.com"), null);
  assert.equal(emailHref("user@example.com?subject=leak"), null);
  assert.equal(emailHref(""), null);
});

test("an empty workbook returns a successful empty booking list and zero metrics", async () => {
  const { sheets, request, state } = harness();
  sheets.Sheet1.cells.length = 1;
  sheets.Jobs.cells.length = 1;
  const result = request({ action: "listJobs", requestId: undefined, paymentId: undefined });
  assert.deepEqual(result, { ok: true, jobs: [], identityIssueCount: 0 });
  globalThis.fetch = async () => Response.json(result);
  const parsed = await fetchJobs();
  assert.deepEqual(parsed, { jobs: [], rejectedCount: 0, identityIssueCount: 0 });
  assert.deepEqual(calculateJobMetrics(parsed.jobs), {
    pending: 0, confirmedToday: 0, balanceOpen: 0, revenueCompleted: 0, lost: 0, cancelled: 0,
  });
  assert.equal(state.calls.length, 0);
});

test("dashboard metrics account for operator-marked balance collection and Toronto date", () => {
  const jobs = [
    { status: "NEW", balanceDue: 20, quoteTotal: 30 },
    { status: "CONFIRMED", preferredDate: "2026-11-02", balanceDue: 100, quoteTotal: 200 },
    { status: "DONE", balanceDue: 50, balanceCollected: true, quoteTotal: 300 },
    { status: "DONE", balanceDue: 40, balanceCollected: false, quoteTotal: 400,
      squareBilling: { cardPaidCents: 35000, refundedCents: 5000, outstandingCents: 5000 } },
    { status: "LOST", balanceDue: 200, quoteTotal: 200 },
    { status: "CANCELLED", balanceDue: 500, quoteTotal: 500 },
  ];
  const metrics = calculateJobMetrics(jobs, new Date("2026-11-03T02:00:00Z"));
  assert.deepEqual(metrics, { pending: 1, confirmedToday: 1, balanceOpen: 140, revenueCompleted: 700, lost: 1, cancelled: 1 });
});

test("CAD display keeps cents when present", () => {
  assert.match(formatCurrency(1234.56), /1,234\.56/);
  assert.match(formatCurrency(1200), /1,200/);
});

test("gateway exposes allowlisted billing diagnostics while hiding arbitrary provider details", async () => {
  const login = response();
  await sessionHandler({ method: "POST", headers: sameOriginHeaders, body: { passphrase: process.env.DASHBOARD_PASSPHRASE } }, login);
  const cookie = login.headers["set-cookie"].split(";")[0];
  const safe = "Square billing provider request failed: CREATE_INVOICE / HTTP 400 / BAD_REQUEST.";
  for (const error of [safe, safe.replace("BAD_REQUEST", "PRIVATE_SECRET"), safe + " private customer details", safe.replace("CREATE_INVOICE", "GET_PRIVATE_CUSTOMER")]) {
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ ok: false, error }) });
    const res = response();
    await jobsHandler({ method: "POST", headers: { ...sameOriginHeaders, cookie }, body: { action: "createBilling", requestId: "REQ-1" } }, res);
    assert.equal(res.code, 502);
    assert.equal(res.body.error, error === safe ? safe : "The job service rejected the request.");
  }
});

test("completion and request size are checked before dispatch even with a false length", async () => {
  const login = response();
  await sessionHandler({ method: "POST", headers: sameOriginHeaders, body: { passphrase: process.env.DASHBOARD_PASSPHRASE } }, login);
  const headers = { ...sameOriginHeaders, cookie: login.headers["set-cookie"].split(";")[0], "content-length": "1" };
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ ok: true }); };
  for (const actualDurationHours of [undefined, null, 0, -1, 1001]) {
    const res = response();
    await jobsHandler({ method: "POST", headers, body: { action: "completeJob", requestId: "R", actualDurationHours } }, res);
    assert.equal(res.code, 400);
  }
  const res = response();
  await jobsHandler({ method: "POST", headers, body: { action: "updateBooking", requestId: "R", operatorNotes: "字".repeat(6000) } }, res);
  assert.equal(res.code, 413);
  assert.equal(calls, 0);
});

test("raw login and job streams reject forged fields, invalid UTF-8, wrong media types and dishonest lengths", async () => {
  const { Readable } = await import("node:stream");
  const stream = (bytes, headers) => Object.assign(Readable.from([bytes.subarray(0, 3), bytes.subarray(3)]), { method: "POST", headers });
  const login = response();
  await sessionHandler(stream(Buffer.from(JSON.stringify({ passphrase: process.env.DASHBOARD_PASSPHRASE })), sameOriginHeaders), login);
  assert.equal(login.code, 200);
  const headers = { ...sameOriginHeaders, cookie: login.headers["set-cookie"].split(";")[0] };
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw Error("unexpected dispatch"); };
  for (const [body, extra, code] of [
    [Buffer.from('{"role":"admin","passphrase":"x"}'), {}, 400],
    [Buffer.from([255]), {}, 400],
    [Buffer.from("{}"), { "content-type": "text/plain" }, 415],
    [Buffer.from("字".repeat(6000)), { "content-length": "1" }, 413],
  ]) {
    for (const handler of [sessionHandler, jobsHandler]) {
      const res = response();
      await handler(stream(body, { ...headers, ...extra }), res);
      assert.equal(res.code, code);
    }
  }
  assert.equal(calls, 0);
});

test("a duplicate session cookie or trailing unsigned segment cannot authorize a read", async () => {
  const login = response();
  await sessionHandler({ method: "POST", headers: sameOriginHeaders, body: { passphrase: process.env.DASHBOARD_PASSPHRASE } }, login);
  const valid = login.headers["set-cookie"].split(";")[0];
  for (const cookie of [valid + ".", valid + "..extra", valid + "; " + valid]) {
    const result = response();
    await sessionHandler({ method: "GET", headers: { cookie } }, result);
    assert.equal(result.body.authenticated, false);
  }
});
