import { dashboardSource } from "./helpers/gas.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";
import { test } from "node:test";
import { harness } from "./helpers/square-harness.js";
import { relayProperties, relayServices, withAssertion } from "./helpers/relay.js";

const configuredToken = "synthetic-apps-script-token-for-tests-only";
const configuredProperties = {
  DASHBOARD_API_TOKEN: configuredToken,
  ...relayProperties,
  DASHBOARD_SPREADSHEET_ID: "synthetic-test-sheet-id",
  LEAD_CALENDAR_ID: "synthetic-test-lead-calendar-id",
  JOBS_CALENDAR_ID: "synthetic-test-calendar-id",
};
const source = dashboardSource();

function loadScript() {
  const relay = relayServices();
  const context = vm.createContext({
    CacheService: relay.CacheService,
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (name) => configuredProperties[name] || null,
      }),
    },
    SpreadsheetApp: { openById: (spreadsheetId) => ({ spreadsheetId }) },
    Utilities: {
      ...relay.utilities, DigestAlgorithm: { SHA_256: "sha256" }, Charset: { UTF_8: "utf8" },
      computeDigest: (_algorithm, value) => Array.from(createHash("sha256").update(value).digest()),
      formatDate: (date, timeZone, pattern) => {
        const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
          timeZone, year: "numeric", month: "2-digit", day: "2-digit",
          hour: "2-digit", minute: "2-digit", hourCycle: "h23",
        }).formatToParts(date).map(({ type, value }) => [type, value]));
        if (pattern === "HH:mm") return `${parts.hour}:${parts.minute}`;
        if (pattern === "yyyy-MM-dd") return `${parts.year}-${parts.month}-${parts.day}`;
        return "";
      },
    },
    ContentService: {
      MimeType: { JSON: "application/json" },
      createTextOutput: (text) => ({ text, setMimeType() { return this; } }),
    },
  });
  vm.runInContext(source, context);
  return context;
}

function readResponse(output) {
  return JSON.parse(output.text);
}

test("Apps Script does not serve customer data through GET, even with a query token", () => {
  const script = loadScript();
  const result = readResponse(script.doGet({ parameter: { token: configuredToken, action: "listJobs" } }));
  assert.equal(result.ok, false);
  assert.equal(result.error, "Method not allowed.");
  assert.equal(JSON.stringify(result).includes("customerName"), false);
});

test("Apps Script does not accept credentials from query parameters", () => {
  const script = loadScript();
  const result = readResponse(script.doPost({
    parameter: { token: configuredToken },
    postData: { contents: JSON.stringify({ action: "listJobs" }) },
  }));
  assert.equal(result.ok, false);
  assert.equal(result.error, "Unauthorized.");
  assert.equal(JSON.stringify(result).includes("customerName"), false);
});

test("Apps Script rejects malformed JSON and unsupported payload fields", () => {
  const script = loadScript();
  const malformed = readResponse(script.doPost({ postData: { contents: "{" } }));
  assert.equal(malformed.ok, false);
  assert.equal(malformed.error, "Invalid JSON request.");

  const extraField = readResponse(script.doPost({
    postData: { contents: JSON.stringify(withAssertion({ token: configuredToken, action: "confirmBooking", requestId: "REQ-1", jobId: "TEST-1", customerEmail: "leak@example.com" })) },
  }));
  assert.equal(extraField.ok, false);
  assert.equal(extraField.error, "Unsupported request field.");
  assert.equal(JSON.stringify(extraField).includes("leak@example.com"), false);
});

test("Apps Script rejects oversized bodies before parsing them", () => {
  const script = loadScript();
  const result = readResponse(script.doPost({ postData: { contents: "x".repeat(16385) } }));
  assert.equal(result.ok, false);
  assert.equal(result.error, "Request body is too large.");
});

test("manual communication approval, duplicate suppression and failed retry are locked to Request ID", () => {
  const script = loadScript();
  let saved = { requestId: "REQ-SYNTHETIC", status: "CONFIRMED", email: "sample@example.com", phone: "5550123456", preferredDate: "2026-12-10", preferredTime: "09:00", quoteTotal: 500, depositAmount: 100, communications: { history: [] } };
  let sequence = 0;
  script.LockService = { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) };
  script.Utilities.computeDigest = (_algorithm, value) => [...Buffer.from(value)];
  script.Utilities.base64EncodeWebSafe = (bytes) => Buffer.from(bytes).toString("base64url");
  script.Utilities.DigestAlgorithm = { SHA_256: "sha256" };
  script.Utilities.getUuid = () => `message-${++sequence}`;
  script.getExistingJobRecord_ = () => structuredClone(saved);
  script.saveJobRecord_ = (job) => { saved = structuredClone(job); };
  const approve = { requestId: saved.requestId, operation: "approve", kind: "CONFIRMATION", channel: "EMAIL", language: "en", policyConfirmed: true };
  const first = script.updateCommunication_(approve);
  assert.equal(first.communications.history[0].status, "PENDING_EXTERNAL");
  assert.throws(() => script.updateCommunication_(approve), /already approved/);
  assert.throws(() => script.updateCommunication_({ ...approve, requestId: "OTHER" }), /exact Request ID/);
  script.updateCommunication_({ requestId: saved.requestId, operation: "resolve", messageId: "message-1", deliveryStatus: "FAILED" });
  assert.equal(script.updateCommunication_(approve).communications.history.length, 2);
  script.updateCommunication_({ requestId: saved.requestId, operation: "resolve", messageId: "message-2", deliveryStatus: "SENT" });
  assert.throws(() => script.updateCommunication_(approve), /already approved/);
  assert.throws(() => script.updateCommunication_({ requestId: saved.requestId, operation: "resolve", messageId: "message-2", deliveryStatus: "FAILED" }), /already recorded/);
});

test("Apps Script independently rejects forged terminal status and invalid reasons", () => {
  const script = loadScript();
  for (const payload of [
    { action: "markLost", requestId: "REQ-1", reasonCode: "PRICE", reasonNote: "Too expensive", status: "LOST" },
    { action: "cancelBooking", requestId: "REQ-1", reasonCode: "PRICE", reasonNote: "Wrong category" },
    { action: "markLost", requestId: "REQ-1", reasonCode: "OTHER", reasonNote: "x" },
    { action: "correctTerminalReason", jobId: "JOB-1", reasonCode: "OTHER", reasonNote: "Missing Request ID" },
  ]) {
    const result = readResponse(script.doPost({ postData: { contents: JSON.stringify(withAssertion({ token: configuredToken, ...payload })) } }));
    assert.equal(result.ok, false);
    assert.match(result.error, /Unsupported request field|Invalid terminal reason|valid Request ID/);
  }
});

test("dashboard Apps Script uses configured spreadsheet ID and has no bound-sheet dependency", () => {
  const script = loadScript();
  assert.equal(script.getDashboardSpreadsheet_().spreadsheetId, "synthetic-test-sheet-id");
  assert.equal(source.includes("getActiveSpreadsheet"), false);
  assert.equal(script.getConfig_().leadCalendarId, "synthetic-test-lead-calendar-id");
  assert.equal(script.getConfig_().jobsCalendarId, "synthetic-test-calendar-id");
});

test("booking normalization accepts the website service JSON field and display durations", () => {
  const script = loadScript();
  const detailsIndex = script.HEADER_ALIASES.serviceDetails.indexOf("Service-Specific Fields (JSON)");
  assert.notEqual(detailsIndex, -1);
  assert.equal(script.parseDurationHours_("2h"), 2);
  assert.equal(script.parseDurationHours_("2.5 hours"), 2.5);
  assert.equal(script.parseDurationHours_("unknown"), null);
  assert.equal(script.normalizeDateField_("2026-11-12"), "2026-11-12");
  assert.equal(script.normalizeTimeField_("9:05"), "09:05");
  assert.equal(script.normalizeTimeField_("25:05"), "");
  assert.equal(script.normalizeJobRecord_({ jobId: "legacy-job" }).requestId, "");
});

test("time-only spreadsheet cells retain their wall time in the spreadsheet timezone", () => {
  const script = loadScript();
  const cellDate = new Date("2026-11-05T17:00:00.000Z"); // 9:00 AM in Pacific, noon in Toronto.
  assert.equal(script.normalizeSpreadsheetDateCell_("preferredTime", cellDate, "America/Los_Angeles"), "09:00");
  assert.equal(script.normalizeSpreadsheetDateCell_("preferredTime", cellDate, "America/Toronto"), "12:00");
});

test("booking rows normalize Date-valued date and time cells using the Sheet timezone", () => {
  const script = loadScript();
  const values = [
    ["jobId", "requestId", "Preferred Date", "Preferred Time", "Full Name"],
    ["JOB-1", "REQ-1", new Date("2026-11-05T08:00:00.000Z"), new Date("2026-11-05T17:00:00.000Z"), "Sample Customer"],
  ];
  const sheet = {
    getLastRow: () => values.length,
    getDataRange: () => ({ getValues: () => values }),
  };
  const spreadsheet = {
    getSheetByName: () => sheet,
    getSpreadsheetTimeZone: () => "America/Los_Angeles",
  };
  const rows = script.readSheetRows_(spreadsheet, "Sheet1");
  assert.equal(rows[0].preferredDate, "2026-11-05");
  assert.equal(rows[0].preferredTime, "09:00");
});

test("schedule writeback targets a unique Request ID row and preserves its display formats", () => {
  const script = loadScript();
  const values = [
    ["Preferred Date", "Preferred Time", "Request ID"],
    ["2026-11-05", "09:00", "REQ-1"],
  ];
  const formats = [["yyyy-mm-dd", "h:mm AM/PM", "@"], ["yyyy-mm-dd", "h:mm AM/PM", "@"]];
  const range = (row, col, rowCount = 1, colCount = 1) => ({
    getValues: () => values.slice(row - 1, row - 1 + rowCount).map((line) => line.slice(col - 1, col - 1 + colCount)),
    getFormula: () => "", getValue: () => values[row - 1][col - 1],
    setValue: (value) => { values[row - 1][col - 1] = value; },
    getNumberFormat: () => formats[row - 1][col - 1],
    setNumberFormat: (value) => { formats[row - 1][col - 1] = value; },
  });
  const sheet = {
    getLastRow: () => values.length,
    getLastColumn: () => values[0].length,
    getRange: (row, col, rowCount, colCount) => range(row, col, rowCount, colCount),
  };
  script.getDashboardSpreadsheet_ = () => ({ getSheetByName: () => sheet, getSpreadsheetTimeZone: () => "America/Los_Angeles" });
  script.writeBookingSchedule_({ requestId: "REQ-1", preferredDate: "2026-11-06", preferredTime: "12:00" });
  assert.deepEqual(values[1], ["2026-11-06", "12:00", "REQ-1"]);
  assert.deepEqual(formats[1], ["yyyy-mm-dd", "h:mm AM/PM", "@"]);
});

test("lifecycle writes update the first intake Status column without touching the duplicate automation status", () => {
  const script = loadScript();
  const values = [["Request ID", "Status", "Status"], ["REQ-1", "NEW", "automation value"]];
  const sheet = {
    getLastRow: () => values.length,
    getLastColumn: () => values[0].length,
    getRange(row, col, rowCount = 1, colCount = 1) {
      return {
        getValues: () => values.slice(row - 1, row - 1 + rowCount).map((line) => line.slice(col - 1, col - 1 + colCount)),
        getFormula: () => "", getValue: () => values[row - 1][col - 1],
        setValue: (value) => { values[row - 1][col - 1] = value; },
      };
    },
  };
  script.getDashboardSpreadsheet_ = () => ({ getSheetByName: () => sheet });
  const snapshot = script.writeBookingStatus_({ requestId: "REQ-1", status: "CONFIRMED" });
  assert.deepEqual(values[1], ["REQ-1", "CONFIRMED", "automation value"]);
  script.restoreBookingStatus_(snapshot);
  assert.deepEqual(values[1], ["REQ-1", "NEW", "automation value"]);
  assert.equal(script.getHeaderMap_(values[0]).Status, 1);
});

test("estimated duration is written to intake with the schedule and restored on rollback", () => {
  const script = loadScript();
  const values = [["Preferred Date", "Preferred Time", "Request ID", "Estimated Time"], ["2026-11-05", "09:00", "REQ-1", "2h"]];
  const formats = [["@", "@", "@", "@"], ["@", "@", "@", "@"]];
  const sheet = {
    getLastRow: () => values.length,
    getLastColumn: () => values[0].length,
    getRange(row, col, rowCount = 1, colCount = 1) {
      return {
        getValues: () => values.slice(row - 1, row - 1 + rowCount).map((line) => line.slice(col - 1, col - 1 + colCount)),
        getFormula: () => "", getValue: () => values[row - 1][col - 1],
        setValue: (value) => { values[row - 1][col - 1] = value; },
        getNumberFormat: () => formats[row - 1][col - 1],
        setNumberFormat: (value) => { formats[row - 1][col - 1] = value; },
      };
    },
  };
  script.getDashboardSpreadsheet_ = () => ({ getSheetByName: () => sheet, getSpreadsheetTimeZone: () => "America/Toronto" });
  const snapshot = script.writeBookingSchedule_({ requestId: "REQ-1", preferredDate: "2026-11-06", preferredTime: "10:30", estimatedTimeHours: 2.5 }, true);
  assert.deepEqual(values[1], ["2026-11-06", "10:30", "REQ-1", "2.5h"]);
  script.restoreBookingSchedule_(snapshot);
  assert.deepEqual(values[1], ["2026-11-05", "09:00", "REQ-1", "2h"]);
});

test("intake current event becomes the Jobs ID while historical lead ID remains separate", () => {
  const script = loadScript();
  const values = [["Request ID", "Status", "Booking Calendar Event ID", "Lead Calendar Event ID"], ["REQ-1", "DEPOSIT_SENT", "lead-1", ""], ["REQ-2", "NEW", "lead-2", ""]];
  const sheet = {
    getLastRow: () => values.length, getLastColumn: () => values[0].length,
    getDataRange: () => ({ getValues: () => values }),
    getRange(row, col, nr = 1, nc = 1) { return {
      getValues: () => values.slice(row - 1, row - 1 + nr).map(line => line.slice(col - 1, col - 1 + nc)),
      getFormula: () => "", getValue: () => values[row - 1][col - 1],
      setValue: value => { values[row - 1][col - 1] = value; },
    }; },
  };
  const book = { getSheetByName: () => sheet, getSpreadsheetTimeZone: () => "America/Toronto" };
  script.getDashboardSpreadsheet_ = () => book;
  script.buildJobId_ = () => "JOB";
  const snapshot = script.writeBookingStatus_({ requestId: "REQ-1", status: "CONFIRMED", leadCalendarEventId: "lead-1", calendarEventId: "job-1" });
  assert.deepEqual(values[1], ["REQ-1", "CONFIRMED", "job-1", "lead-1"]);
  const rows = script.readSheetRows_(book, "Sheet1");
  assert.equal(rows[0].leadCalendarEventId, "lead-1");
  assert.equal(rows[1].leadCalendarEventId, "lead-2");
  script.restoreBookingStatus_(snapshot);
  assert.deepEqual(values[1], ["REQ-1", "DEPOSIT_SENT", "lead-1", ""]);
});

test("intake writes literal customer fields, typed coordinates and an isolated lead header", () => {
  const source = readFileSync(new URL("../test-fixtures/booking-intake/Code.gs", import.meta.url), "utf8");
  const headers = Array(32).fill("");
  headers[24] = "Request ID"; headers[25] = "Booking Calendar Event ID"; headers[29] = "Lead Source";
  const row = Array(32).fill("unowned");
  const formulas = [];
  let description, locked = false;
  const sheet = {
    getLastRow: () => 1, getLastColumn: () => headers.length,
    getRange(r, c) {
      const write = (value, offset = 0) => {
        assert.equal(locked, true);
        assert.equal(r, 2);
        if (typeof value === "string" && value.startsWith("=")) formulas.push(c + offset);
        row[c - 1 + offset] = typeof value === "string" ? value.replace(/^'/, "") : value;
      };
      return {
        getValues: () => [r === 1 ? headers : [row[c - 1]]],
        getFormulas: () => [[formulas.includes(c) ? row[c - 1] : ""]],
        setValues: ([values]) => values.forEach(write), setValue: write,
      };
    },
  };
  const script = vm.createContext({
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => "synthetic" }) },
    Utilities: { getUuid: () => "REQ-A" },
    SpreadsheetApp: { openById: () => ({ getSheetByName: () => sheet }), flush() {} },
    LockService: { getScriptLock: () => ({ waitLock() { locked = true; }, hasLock: () => locked, releaseLock() { locked = false; } }) },
    CalendarApp: { getCalendarById: () => ({ createEvent(_title, _start, _end, details) {
      description = details.description;
      return { getId: () => "lead-A" };
    } }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: text => ({ setMimeType: () => JSON.parse(text) }) },
  });
  vm.runInContext(source, script);
  const payload = { testToken: "synthetic", serviceType: "junk", preferred: { date: "2026-12-15", time: "10:00" },
    contact: { fullName: "Synthetic Intake Contact", email: "intake@example.invalid", phone: "+15145550123" },
    addresses: { pickup: { formattedAddress: "=1+2", placeId: "sample", lat: 45, lng: -73 } },
    additionalNotes: "=2+3\nRequest ID: OTHER" };
  const submit = () => script.doPost({ postData: { contents: JSON.stringify(payload) } });
  assert.equal(submit().ok, true);
  assert.equal(locked, false);
  assert.deepEqual(formulas, []);
  for (const [column, expected] of [[2, "2026-12-15"], [3, "10:00"], [7, payload.contact.fullName],
    [8, payload.contact.phone], [9, payload.contact.email],
    [10, "=1+2"], [13, -73], [22, payload.additionalNotes]]) {
    const cell = sheet.getRange(2, column);
    assert.equal(cell.getValues()[0][0], expected);
    assert.equal(cell.getFormulas()[0][0], "");
  }
  assert.deepEqual(row.slice(24), ["REQ-A", "lead-A", "unowned", "unowned", "unowned", "Test", "unowned", "unowned"]);
  const dashboard = loadScript();
  assert.equal(dashboard.leadEventHasRequestId_({ getDescription: () => description }, "REQ-A"), true);
  assert.equal(dashboard.leadEventHasRequestId_({ getDescription: () => description }, "OTHER"), false);
  payload.preferred.date = "=1+2";
  assert.equal(submit().ok, false);
  assert.deepEqual(formulas, []);
});

test("dashboard script rejects Job ID alone before any booking write", () => {
  const script = loadScript();
  assert.throws(() => script.validateDashboardPayload_("confirmBooking", { jobId: "JOB-1" }), /Request ID/);
});

test("Apps Script independently rejects invalid mutations with no service writes", () => {
  const { context, properties, state, sheets } = harness();
  const valid = { token: properties.DASHBOARD_API_TOKEN, action: "updateBooking",
    requestId: "REQ-1", operatorNotes: "Synthetic note" };
  for (const [overrides, error] of [
    [{ token: undefined }, /Unauthorized/],
    [{ token: "incorrect-synthetic-token" }, /Unauthorized/],
    [{ requestId: undefined }, /valid Request ID/],
    [{ extra: true }, /Unsupported request field/],
    [{ quoteTotal: "100" }, /Invalid quoteTotal/],
    [{ action: "unsupported" }, /Unsupported action/],
  ]) {
    const before = JSON.stringify(sheets);
    const result = readResponse(context.doPost({ postData: { contents: JSON.stringify(withAssertion({ ...valid, ...overrides }, { nowMs: Date.parse(state.now) })) } }));
    assert.equal(result.ok, false);
    assert.match(result.error, error);
    assert.equal(JSON.stringify(sheets), before);
    assert.equal(state.acquired, 0);
  }

  sheets.Sheet1.cells.push([...sheets.Sheet1.cells[1]]);
  const before = JSON.stringify(sheets);
  const result = readResponse(context.doPost({ postData: { contents: JSON.stringify(withAssertion(valid, { nowMs: Date.parse(state.now) })) } }));
  assert.equal(result.ok, false);
  assert.match(result.error, /duplicate Request ID/);
  assert.equal(JSON.stringify(sheets), before);
  assert.equal(state.acquired, state.released);
  assert.equal(state.calls.length, 0);
});
