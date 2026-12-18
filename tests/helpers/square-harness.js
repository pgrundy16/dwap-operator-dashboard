import { dashboardSource } from "./gas.js";
import assert from "node:assert/strict";
import vm from "node:vm";
import { createHash } from "node:crypto";

const source = dashboardSource();
import { relayProperties, relayServices, withAssertion } from "./relay.js";
const token = "synthetic-dashboard-token-at-least-32-characters";

function sheet(initial) {
  return {
    cells: structuredClone(initial), formulas: {}, failSave: false, dropSave: false, uncertainSave: false,
    getLastRow() { return this.cells.length; },
    getLastColumn() { return Math.max(0, ...this.cells.map(row => row.length)); },
    getDataRange() { return this.getRange(1, 1, this.getLastRow(), this.getLastColumn()); },
    getRange(row, col, height = 1, width = 1) {
      return {
        getFormula: () => this.formulas[[row, col]] || "",
        getValue: () => this.cells[row - 1]?.[col - 1] ?? "",
        getFormulas: () => Array.from({ length: height }, (_, r) => Array.from({ length: width }, (_, c) => this.formulas[[row + r, col + c]] || "")),
        getValues: () => Array.from({ length: height }, (_, r) => Array.from({ length: width }, (_, c) => this.cells[row - 1 + r]?.[col - 1 + c] ?? "")),
        setValue: value => this.getRange(row, col).setValues([[value]]),
        setValues: values => {
          if (row > 1 && this.failSave) throw Error("synthetic failure");
          if (row > 1 && this.dropSave) return;
          values.forEach((valuesRow, r) => valuesRow.forEach((value, c) => {
            this.cells[row - 1 + r] ||= [];
            const key = [row + r, col + c];
            delete this.formulas[key];
            if (typeof value === "string" && value.startsWith("=")) this.formulas[key] = value;
            this.cells[row - 1 + r][col - 1 + c] = typeof value === "string" ? value.replace(/^'/, "") : value;
          }));
          if (row > 1 && this.uncertainSave) throw Error("response lost after save");
        },
      };
    },
    appendRow(row) { this.getRange(this.cells.length + 1, 1, 1, row.length).setValues([row]); },
  };
}

export function harness() {
  const properties = { ...relayProperties, DASHBOARD_API_TOKEN: token, SQUARE_WEBHOOK_TOKEN: "synthetic-webhook-token-at-least-32-characters", DASHBOARD_SPREADSHEET_ID: "synthetic-sheet", SQUARE_ENVIRONMENT: "sandbox", SQUARE_SANDBOX_ACCESS_TOKEN: "synthetic-square-token", SQUARE_SANDBOX_LOCATION_ID: "LOCATION-1" };
  const sheets = {};
  const state = { now: "2026-12-07T15:00:00Z", calls: [], acquired: 0, released: 0, httpStatus: 200, invalidJson: false, networkFailure: false,
    payment: { id: "PAY-1", reference_id: "REQ-1", location_id: "LOCATION-1", source_type: "CARD", status: "COMPLETED", amount_money: { amount: 10000, currency: "CAD" }, updated_at: "2026-12-07T12:00:00Z", customer_id: "CUSTOMER-1", order_id: "ORDER-1", card_details: { private: "must-not-persist" } },
  };
  const relay = relayServices();
  class ClockDate extends Date {
    constructor(...args) { super(...(args.length ? args : [state.now])); }
    static now() { return Date.parse(state.now); }
  }
  const context = vm.createContext({
    Date: ClockDate,
    ScriptApp: { AuthMode: { FULL: "FULL" }, requireScopes(mode, scopes) {
      assert.equal(mode, "FULL"); state.requiredScopes = Array.from(scopes);
      if (state.authorizationRequired) throw Error("Synthetic Google consent prompt");
    } },
    CacheService: relay.CacheService,
    Utilities: { ...relay.utilities, DigestAlgorithm: { SHA_256: "sha256" }, Charset: { UTF_8: "utf8" },
      getUuid: () => "synthetic-message",
      computeDigest: (_algorithm, value) => Array.from(createHash("sha256").update(value).digest()), formatDate: (date, timeZone) => {
      const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date).map(({ type, value }) => [type, value]));
      return `${parts.year}-${parts.month}-${parts.day}`;
    } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: name => properties[name] || null }) },
    SpreadsheetApp: { openById: () => ({ getSheetByName: name => sheets[name], getSpreadsheetTimeZone: () => "America/Toronto" }), flush() {} },
    LockService: { getScriptLock: () => ({
      waitLock(ms) {
        (state.lockWaits ??= []).push(ms);
        if (state.acquired !== state.released) throw Error("Simulated lock timeout");
        state.acquired++;
      },
      releaseLock() { assert.equal(state.acquired, state.released + 1); state.released++; },
    }) },
    UrlFetchApp: { fetch(url, options) {
      assert.equal(state.acquired, state.released + 1);
      state.calls.push({ url, options });
      if (state.networkFailure) throw Error("private provider failure");
      if (state.respond) return state.respond(url, options);
      return { getResponseCode: () => state.httpStatus, getContentText: () => state.invalidJson ? "{" : JSON.stringify({ payment: state.payment }) };
    } },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: text => ({ text, setMimeType() { return this; } }) },
  });
  vm.runInContext(source, context);
  // Start with the previous schema to exercise a real header append and row migration.
  const oldHeaders = Array.from(context.CANONICAL_HEADERS).filter(name => !["squareDepositEvidence", "squareBilling"].includes(name));
  const record = { requestId: "REQ-1", jobId: "JOB-1", customerName: "Synthetic Customer", email: "synthetic@example.invalid", status: "DEPOSIT_SENT", quoteTotal: 500, depositAmount: 100, balanceDue: 400, depositPaid: false, balanceCollected: false, calendarEventId: "jobs-event", leadCalendarEventId: "lead-event" };
  const intakeHeaders = oldHeaders.map(name => name === "status" ? "Status" : name);
  sheets.Sheet1 = sheet([intakeHeaders, oldHeaders.map(name => record[name] ?? "")]);
  sheets.Jobs = sheet([oldHeaders, oldHeaders.map(name => record[name] ?? "")]);
  const request = (overrides = {}) => {
    const payload = { token, action: "verifyDeposit", requestId: "REQ-1", paymentId: "PAY-1", ...overrides };
    // Square webhooks use their own credential; every dashboard action also carries the gateway's signed assertion.
    const body = payload.action === "squareWebhook" || payload.assertion === null ? payload : withAssertion(payload, { nowMs: Date.parse(state.now) });
    if (body.assertion === null) delete body.assertion;
    return JSON.parse(context.doPost({ postData: { contents: JSON.stringify(body) } }).text);
  };
  return { context, state, properties, sheets, request };
}
