var CANONICAL_HEADERS = [
  "jobId",
  "requestId",
  "status",
  "serviceType",
  "customerName",
  "phone",
  "email",
  "preferredDate",
  "preferredTime",
  "estimatedTimeHours",
  "helpersNeeded",
  "pickupAddress",
  "dropoffAddress",
  "stairsInvolved",
  "elevatorAtPickup",
  "elevatorAtDropoff",
  "submittedAt",
  "additionalNotes",
  "serviceDetails",
  "quoteTotal",
  "depositAmount",
  "balanceDue",
  "depositLink",
  "depositSentAt",
  "depositPaid",
  "confirmedAt",
  "completedAt",
  "actualDurationHours",
  "operatorNotes",
  "archiveOn",
  "riskFlags",
  "calendarEventId",
  "leadCalendarEventId",
  "balanceCollected",
  "squareDepositEvidence",
  "squareBilling",
  "communications",
  "terminalState",
];

var HEADER_ALIASES = {
  jobId: ["jobId", "job_id", "Job ID"],
  requestId: ["requestId", "request_id", "Request ID", "Booking ID", "bookingId", "id"],
  status: ["status", "Status"],
  serviceType: ["serviceType", "service_type", "Service Type", "Move Type"],
  customerName: ["customerName", "customer_name", "Customer Name", "Name", "Full Name"],
  phone: ["phone", "Phone", "Phone Number"],
  email: ["email", "Email", "Email Address"],
  preferredDate: ["preferredDate", "preferred_date", "Preferred Date", "Move Date", "Date"],
  preferredTime: ["preferredTime", "preferred_time", "Preferred Time", "Move Time", "Time"],
  estimatedTimeHours: ["estimatedTimeHours", "estimated_time_hours", "Estimated Time", "Estimated Hours"],
  helpersNeeded: ["helpersNeeded", "helpers_needed", "Helpers Needed", "Helpers"],
  pickupAddress: ["pickupAddress", "pickup_address", "Pickup Address", "Origin Address"],
  dropoffAddress: ["dropoffAddress", "dropoff_address", "Dropoff Address", "Destination Address"],
  stairsInvolved: ["stairsInvolved", "stairs_involved", "Stairs Involved", "Stairs"],
  elevatorAtPickup: ["elevatorAtPickup", "elevator_at_pickup", "Elevator At Pickup", "Pickup Elevator"],
  elevatorAtDropoff: ["elevatorAtDropoff", "elevator_at_dropoff", "Elevator At Dropoff", "Dropoff Elevator"],
  submittedAt: ["submittedAt", "submitted_at", "Submitted At", "Timestamp", "Created At"],
  additionalNotes: ["additionalNotes", "additional_notes", "Additional Notes", "Notes"],
  serviceDetails: ["serviceDetails", "service_details", "Service Details", "Service-Specific Fields (JSON)"],
  quoteTotal: ["quoteTotal", "quote_total", "Quote Total", "Quote"],
  depositAmount: ["depositAmount", "deposit_amount", "Deposit Amount", "Deposit"],
  balanceDue: ["balanceDue", "balance_due", "Balance Due", "Balance"],
  depositLink: ["depositLink", "deposit_link", "Deposit Link"],
  depositSentAt: ["depositSentAt", "deposit_sent_at", "Deposit Sent At"],
  depositPaid: ["depositPaid", "deposit_paid", "Deposit Paid"],
  squareDepositEvidence: ["squareDepositEvidence"],
  squareBilling: ["squareBilling"],
  communications: ["communications"],
  terminalState: ["terminalState"],
  confirmedAt: ["confirmedAt", "confirmed_at", "Confirmed At"],
  completedAt: ["completedAt", "completed_at", "Completed At"],
  actualDurationHours: ["actualDurationHours", "actual_duration_hours", "Actual Duration Hours", "Actual Hours"],
  operatorNotes: ["operatorNotes", "operator_notes", "Operator Notes"],
  archiveOn: ["archiveOn", "archive_on", "Archive On"],
  riskFlags: ["riskFlags", "risk_flags", "Risk Flags"],
  calendarEventId: ["calendarEventId", "calendar_event_id", "Jobs Calendar Event ID"],
  leadCalendarEventId: ["leadCalendarEventId", "Lead Calendar Event ID", "Booking Calendar Event ID", "Calendar Event ID"],
  balanceCollected: ["balanceCollected", "Balance Collected"],
};

function consistentOverlay_(intake, saved) {
  if (intake.rawDisplayId && saved.rawDisplayId && intake.rawDisplayId !== saved.rawDisplayId) return false;
  if (!intake.rawStatus || intake.rawStatus === saved.status) return true;
  // A lost response can leave the intake promoted while Jobs still holds the durable intent.
  var pending = saved.terminalState && saved.terminalState.pending;
  return Boolean(pending && pending.source === saved.status && pending.target === intake.rawStatus);
}

function listJobs_(diagnostics) {
  var spreadsheet = getDashboardSpreadsheet_();
  var bookingsRows = readSheetRows_(spreadsheet, CONFIG.bookingsSheetName, diagnostics).map(function(row) {
    // The intake calendar ID is NOT a Jobs calendar event ID.
    row.leadCalendarEventId = row.leadCalendarEventId || "";
    row.calendarEventId = "";
    return row;
  });

  var jobsRows = readSheetRows_(spreadsheet, CONFIG.jobsSheetName, diagnostics);
  var jobsByKey = Object.create(null);
  jobsRows.forEach(function(row) { jobsByKey[row.requestId] = row; });

  var merged = bookingsRows.map(function(bookingRow) {
    var key = bookingRow.requestId;
    var jobsRow = jobsByKey[key];
    if (jobsRow) {
      delete jobsByKey[key];
      if (!consistentOverlay_(bookingRow, jobsRow)) {
        if (!diagnostics) throw new Error("Conflicting booking identity or status. Reconcile manually.");
        diagnostics.identityIssueCount++;
        return null;
      }
    }
    if (diagnostics && diagnostics.invalid && diagnostics.invalid[key]) return null;
    return normalizeJobRecord_(mergeObjects_(bookingRow, jobsRow || {}));
  });

  var orphanCount = Object.keys(jobsByKey).length;
  if (orphanCount && !diagnostics) throw new Error("Jobs Request ID has no intake row. Reconcile manually.");
  if (diagnostics) diagnostics.identityIssueCount += orphanCount;

  return merged.filter(Boolean).filter(shouldIncludeJob_).sort(compareJobs_);
}

function saveSquareDepositEvidence_(spreadsheet, requestId, evidence) {
  var sheet = spreadsheet.getSheetByName(CONFIG.jobsSheetName);
  var values = sheet.getDataRange().getValues();
  var headers = values[0];
  var requestColumn = findHeaderIndex_(getHeaderMap_(headers), HEADER_ALIASES.requestId);
  var matchingRows = [];
  values.slice(1).forEach(function(row, index) {
    if (row[requestColumn] === requestId) matchingRows.push(index + 2);
  });
  if (requestColumn < 0 || matchingRows.length !== 1) throw new Error("identity");
  var evidenceColumn = headers.indexOf("squareDepositEvidence");
  if (evidenceColumn < 0) {
    evidenceColumn = headers.length;
    sheet.getRange(1, evidenceColumn + 1, 1, 1).setValues([["squareDepositEvidence"]]);
  }
  writableCell_(sheet.getRange(matchingRows[0], evidenceColumn + 1, 1, 1)).setValues([[JSON.stringify(evidence)]]);
}

function getExistingJobRecord_(payload) {
  var mergedJobs = listJobs_();
  var target = mergedJobs.filter(function(job) {
    return matchesPayload_(job, payload);
  })[0];

  if (!target) {
    throw new Error("Job not found for request.");
  }

  return target;
}

function saveJobRecord_(job) {
  var spreadsheet = getDashboardSpreadsheet_();
  if (!isValidDashboardId_(job.requestId)) throw new Error("Missing Request ID.");
  var sheet = spreadsheet.getSheetByName(CONFIG.jobsSheetName);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(CONFIG.jobsSheetName);
  }

  ensureHeaders_(sheet, CANONICAL_HEADERS);

  var headerRow = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var headerMap = getHeaderMap_(headerRow);
  var dataRowCount = Math.max(sheet.getLastRow() - 1, 0);
  var rows = dataRowCount > 0
    ? sheet.getRange(2, 1, dataRowCount, sheet.getLastColumn()).getValues()
    : [];
  var targetIndex = findRowIndex_(rows, headerMap, job);
  if (targetIndex === -1 && !readSheetRows_(spreadsheet, CONFIG.bookingsSheetName).some(function(row) {
    return row.requestId === job.requestId;
  })) throw new Error("Cannot create a Jobs row without a matching intake Request ID.");
  var serialized = serializeForSheet_(job, headerRow);

  var rowNumber = targetIndex === -1 ? sheet.getLastRow() + 1 : targetIndex + 2;
  var formulas = targetIndex === -1 ? [] : sheet.getRange(rowNumber, 1, 1, headerRow.length).getFormulas()[0];
  // Only write contiguous owned spans. Reading a formula's value and writing it
  // back would silently replace the formula with a constant.
  var start = -1;
  for (var i = 0; i <= headerRow.length; i++) {
    var field = findCanonicalField_(headerRow[i]);
    var owned = field && CANONICAL_HEADERS.indexOf(field) !== -1 &&
      findHeaderIndex_(headerMap, HEADER_ALIASES[field]) === i;
    // Payment snapshots belong exclusively to the verified provider writers.
    if (field === "squareBilling" || field === "squareDepositEvidence") owned = false;
    if (owned && !formulas[i]) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      sheet.getRange(rowNumber, start + 1, 1, i - start).setValues([serialized.slice(start, i)]);
      start = -1;
    }
  }
}

function writableCell_(range) {
  if (range.getFormula()) throw new Error("Cannot replace a workbook formula. Reconcile manually.");
  return range;
}

function sheetLiteral_(value) {
  return typeof value === "string" && /^[\s\uFEFF]*[=+@'-]/.test(value) ? "'" + value : value;
}

function normalizeSpreadsheetDateCell_(field, value, timeZone) {
  if (Object.prototype.toString.call(value) !== "[object Date]" || isNaN(value.getTime())) return value;
  if (field === "preferredDate") return Utilities.formatDate(value, timeZone, "yyyy-MM-dd");
  if (field === "preferredTime") return Utilities.formatDate(value, timeZone, "HH:mm");
  return value;
}

function validateStoredRecord_(record, isIntake) {
  var error = new Error("Stored booking data needs review.");
  if (record.jobId && !isValidDashboardId_(record.jobId)) throw error;
  if (!DashboardContracts.status(normalizeStatus_(record.status)) && !(isIntake && !record.status)) throw error;
  if (record.preferredDate && !DashboardContracts.dateOnly(record.preferredDate)) throw error;
  if (record.preferredTime && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(record.preferredTime)) throw error;
  ["quoteTotal", "depositAmount", "balanceDue", "estimatedTimeHours", "actualDurationHours"].forEach(function(field) {
    var raw = record[field];
    if (raw === undefined || raw === null || raw === "") return;
    if (field === "estimatedTimeHours") {
      if (!DashboardContracts.hours(parseDurationHours_(raw), 24)) throw error;
    } else if (field === "actualDurationHours" ? !DashboardContracts.hours(raw, 1000) : DashboardContracts.cents(raw) === null) throw error;
  });
  ["depositPaid", "balanceCollected", "stairsInvolved", "elevatorAtPickup", "elevatorAtDropoff"].forEach(function(field) {
    var raw = record[field];
    if (raw != null && raw !== "" && !/^(true|yes|y|1|false|no|n|0)$/i.test(String(raw))) throw error;
  });
  ["squareBilling", "squareDepositEvidence", "communications", "terminalState", "serviceDetails", "riskFlags"].forEach(function(field) {
    var raw = record[field];
    if (raw == null || raw === "") return;
    if (typeof raw !== "string" || raw.length > 50000) throw error;
    var data;
    try { data = JSON.parse(raw); } catch (ignored) { throw error; }
    if (!DashboardContracts.safeTree(data) || (field === "riskFlags" ? !Array.isArray(data) : !DashboardContracts.object(data))) throw error;
    if (field === "riskFlags" || field === "serviceDetails") return;
    if (data.schemaVersion !== undefined && data.schemaVersion !== 1) throw error;
    if (field === "communications" && (!DashboardContracts.messageHistory(data.history) ||
        data.history.some(function(item) { return typeof item.fingerprint !== "string" || !item.fingerprint; }))) throw error;
    if (field === "terminalState" && (!Object.keys(data).length || !DashboardContracts.terminalLedger(data))) throw error;
    if (field === "squareBilling" || field === "squareDepositEvidence") {
      if (data.schemaVersion !== 1 || data.requestId !== record.requestId || data.environment !== "sandbox" || data.source !== "square") throw error;
      if (field === "squareBilling" && (!DashboardContracts.object(data.intent) || !Number.isSafeInteger(data.intent.quoteCents) ||
          !Number.isSafeInteger(data.intent.depositCents) || !Array.isArray(data.paymentIds) || !Array.isArray(data.eventIds))) throw error;
      if (field === "squareDepositEvidence" && (!data.paymentId || !DashboardContracts.instant(data.squareUpdatedAt) || data.currency !== "CAD" ||
          !Number.isSafeInteger(data.amountCents) || !Number.isSafeInteger(data.refundedCents) || data.refundedCents < 0 ||
          data.refundedCents > data.amountCents)) throw error;
    }
    record[field] = data;
  });
}

function readSheetRows_(spreadsheet, sheetName, diagnostics) {
  var sheet = spreadsheet.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() < 1) throw new Error("Missing Sheet or headers.");

  var values = sheet.getDataRange().getValues();
  var headers = values[0];
  var headerMap = getHeaderMap_(headers);
  var sheetTimeZone = spreadsheet.getSpreadsheetTimeZone
    ? spreadsheet.getSpreadsheetTimeZone()
    : getTimezone_();

  var seen = Object.create(null);
  if (headers.filter(function(header) { return HEADER_ALIASES.requestId.indexOf(header) !== -1; }).length !== 1) {
    throw new Error("Missing or ambiguous Request ID column.");
  }
  var intake = sheetName === CONFIG.bookingsSheetName;
  var mapped = headers.map(findCanonicalField_);
  mapped.forEach(function(field, index) {
    if (!field || mapped.indexOf(field) === index) return;
    if (intake && field === "status" && headers[index] === "Status" && headers[mapped.indexOf(field)] === "Status" && mapped.filter(function(key) { return key === field; }).length === 2) return;
    if (intake && field === "leadCalendarEventId" && headers.indexOf("Booking Calendar Event ID") !== -1 && headers.indexOf("Lead Calendar Event ID") !== -1 && mapped.filter(function(key) { return key === field; }).length === 2) return;
    throw new Error("Ambiguous workbook column.");
  });
  return values.slice(1).map(function(row) {
    var record = {};

    Object.keys(HEADER_ALIASES).forEach(function(field) {
      var index = findHeaderIndex_(headerMap, HEADER_ALIASES[field]);
      if (index !== -1) {
        record[field] = normalizeSpreadsheetDateCell_(field, row[index], sheetTimeZone);
        if (field === "leadCalendarEventId" && !record[field]) {
          var legacyIndex = headers.indexOf("Booking Calendar Event ID");
          record[field] = legacyIndex < 0 ? "" : row[legacyIndex];
        }
      }
    });

    return record;
  }).filter(function(record) {
    if (!hasMeaningfulRowData_(record)) return false;
    // Only list requests may skip a row with an unusable identity. All write
    // callers keep the strict read so they cannot act on incomplete history.
    if (diagnostics && !isValidDashboardId_(record.requestId)) {
      diagnostics.identityIssueCount++;
      return false;
    }
    if (diagnostics && seen[record.requestId]) {
      diagnostics.invalid = diagnostics.invalid || Object.create(null);
      diagnostics.invalid[record.requestId] = true;
      diagnostics.identityIssueCount++;
      return false;
    }
    if (!isValidDashboardId_(record.requestId) || seen[record.requestId]) {
      throw new Error("Missing or duplicate Request ID. Reconcile manually.");
    }
    seen[record.requestId] = true;
    return true;
  }).map(function(record) {
    try {
      validateStoredRecord_(record, intake);
      var canonical = normalizeJobRecord_(record);
      Object.defineProperties(canonical, {
        rawStatus: { value: normalizeStatus_(record.status) },
        rawDisplayId: { value: record.jobId },
      });
      return canonical;
    } catch (error) {
      if (!diagnostics) throw error;
      diagnostics.invalid = diagnostics.invalid || Object.create(null);
      diagnostics.invalid[record.requestId] = true;
      diagnostics.identityIssueCount++;
      return null;
    }
  }).filter(Boolean);
}

function normalizeJobRecord_(record) {
  var normalized = {};

  CANONICAL_HEADERS.forEach(function(field) {
    normalized[field] = normalizeField_(field, record ? record[field] : "");
  });

  if (!normalized.jobId) {
    normalized.jobId = buildJobId_(normalized);
  }

  if (!normalized.status) {
    normalized.status = "NEW";
  }

  if (
    normalized.balanceDue === null &&
    normalized.quoteTotal !== null &&
    normalized.depositAmount !== null
  ) {
    normalized.balanceDue = (DashboardContracts.cents(normalized.quoteTotal) - DashboardContracts.cents(normalized.depositAmount)) / 100;
  }

  return normalized;
}

function normalizeField_(field, value) {
  if (value === null || value === undefined) {
    value = "";
  }

  if (field === "preferredDate") {
    return normalizeDateField_(value);
  }

  if (field === "preferredTime") {
    return normalizeTimeField_(value);
  }

  if (
    field === "submittedAt" ||
    field === "depositSentAt" ||
    field === "confirmedAt" ||
    field === "completedAt" ||
    field === "archiveOn"
  ) {
    return normalizeDateTimeField_(value);
  }

  if (field === "serviceDetails" || field === "squareDepositEvidence" || field === "squareBilling" || field === "communications" || field === "terminalState") {
    return normalizeObjectField_(value);
  }

  if (field === "riskFlags") {
    return normalizeArrayField_(value);
  }

  if (
    field === "stairsInvolved" ||
    field === "elevatorAtPickup" ||
    field === "elevatorAtDropoff" ||
    field === "depositPaid" ||
    field === "balanceCollected"
  ) {
    return normalizeBoolean_(value);
  }

  if (
    field === "estimatedTimeHours" ||
    field === "helpersNeeded" ||
    field === "quoteTotal" ||
    field === "depositAmount" ||
    field === "balanceDue" ||
    field === "actualDurationHours"
  ) {
    return field === "estimatedTimeHours" ? parseDurationHours_(value) : parseNumber_(value);
  }

  if (field === "status") {
    return normalizeStatus_(value);
  }

  return value === "" ? "" : String(value);
}

function normalizeObjectField_(value) {
  if (!value) {
    return {};
  }

  if (Object.prototype.toString.call(value) === "[object Object]") {
    return value;
  }

  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch (error) {
      return { summary: value };
    }
  }

  return {};
}

function normalizeArrayField_(value) {
  if (!value) {
    return [];
  }

  if (Object.prototype.toString.call(value) === "[object Array]") {
    return value;
  }

  if (typeof value === "string") {
    try {
      var parsed = JSON.parse(value);
      return Object.prototype.toString.call(parsed) === "[object Array]" ? parsed : [value];
    } catch (error) {
      return value.split(/\s*,\s*/).filter(Boolean);
    }
  }

  return [];
}

function normalizeBoolean_(value) {
  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "number") {
    return value !== 0;
  }

  if (!value) {
    return false;
  }

  return /^(true|yes|y|1)$/i.test(String(value));
}

function normalizeDateField_(value) {
  if (!value) {
    return "";
  }

  if (Object.prototype.toString.call(value) === "[object Date]" && !isNaN(value.getTime())) {
    return formatDate_(value, "yyyy-MM-dd");
  }

  var dateOnly = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) {
    var exactDate = new Date(dateOnly + "T12:00:00Z");
    return !isNaN(exactDate.getTime()) && exactDate.toISOString().slice(0, 10) === dateOnly ? dateOnly : "";
  }

  var parsed = parseDate_(value);
  if (!parsed) {
    return String(value);
  }

  return formatDate_(parsed, "yyyy-MM-dd");
}

function normalizeTimeField_(value) {
  if (!value) {
    return "";
  }

  if (Object.prototype.toString.call(value) === "[object Date]" && !isNaN(value.getTime())) {
    return formatDate_(value, "HH:mm");
  }

  var trimmed = String(value).trim();
  var clockMatch = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (clockMatch) {
    var hour = Number(clockMatch[1]);
    var minute = Number(clockMatch[2]);
    if (hour > 23 || minute > 59) return "";
    return (hour < 10 ? "0" : "") + hour + ":" + clockMatch[2];
  }

  var parsed = parseDate_(value);
  if (!parsed) {
    return trimmed;
  }

  return formatDate_(parsed, "HH:mm");
}

function normalizeDateTimeField_(value) {
  if (!value) {
    return "";
  }

  if (Object.prototype.toString.call(value) === "[object Date]" && !isNaN(value.getTime())) {
    return value.toISOString();
  }

  var parsed = parseDate_(value);
  return parsed ? parsed.toISOString() : String(value);
}

function parseNumber_(value) {
  if (value === "" || value === null || value === undefined) {
    return null;
  }

  var number = Number(value);
  return isNaN(number) ? null : number;
}

function isValidMoneyAmount_(value) {
  return DashboardContracts.cents(value) !== null;
}

function parseDurationHours_(value) {
  if (value === "" || value === null || value === undefined) return null;
  if (typeof value === "number") return isFinite(value) ? value : null;
  var match = String(value).trim().match(/^([0-9]+(?:\.[0-9]+)?)\s*(?:h|hr|hrs|hour|hours)?$/i);
  return match ? Number(match[1]) : null;
}

function normalizeStatus_(value) {
  return value ? String(value).trim().toUpperCase() : "";
}

function shouldIncludeJob_(job) {
  if (job.status !== CONFIG.statusDone) {
    return true;
  }

  var cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - CONFIG.doneRetentionDays);
  var doneAt = parseDate_(job.completedAt || job.archiveOn || job.preferredDate);

  return !doneAt || doneAt >= cutoff;
}

function compareJobs_(a, b) {
  var aDate = buildCombinedDateTime_(a.preferredDate, a.preferredTime);
  var bDate = buildCombinedDateTime_(b.preferredDate, b.preferredTime);

  return (bDate ? bDate.getTime() : 0) - (aDate ? aDate.getTime() : 0);
}

function buildJobId_(job) {
  var dateSeed = (job.preferredDate || formatDate_(new Date(), "yyyy-MM-dd"))
    .replace(/-/g, "")
    .slice(2);
  var requestSeed = (job.requestId || Utilities.getUuid())
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(0, 6)
    .toUpperCase();

  return "JOB-" + dateSeed + "-" + requestSeed;
}

function hasMeaningfulRowData_(record) {
  var fieldsToCheck = [
    "jobId",
    "requestId",
    "customerName",
    "phone",
    "email",
    "pickupAddress",
    "dropoffAddress",
    "preferredDate",
    "submittedAt",
  ];

  return fieldsToCheck.some(function(field) {
    var value = record[field];

    if (value === null || value === undefined || value === "") {
      return false;
    }

    if (Object.prototype.toString.call(value) === "[object Date]") {
      return !isNaN(value.getTime());
    }

    return String(value).trim() !== "";
  });
}

function ensureHeaders_(sheet, headers) {
  var currentHeaders = sheet.getLastColumn() > 0
    ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    : [];
  // Billing cells can be appended independently. Relabeling existing columns
  // would reinterpret every other row's payment evidence on the next save.
  var present = currentHeaders.map(findCanonicalField_);
  var missing = headers.filter(function(header) { return present.indexOf(header) === -1; });
  if (missing.length) sheet.getRange(1, currentHeaders.length + 1, 1, missing.length).setValues([missing]);
}

function serializeForSheet_(job, headers) {
  return headers.map(function(header) {
    var field = findCanonicalField_(header);
    var value = field ? job[field] : "";

    if (field === "serviceDetails" || field === "riskFlags" || field === "squareDepositEvidence" || field === "squareBilling" || field === "communications" || field === "terminalState") {
      return value && (Object.keys(value).length || value.length) ? JSON.stringify(value) : "";
    }

    // Force numeric-looking phone numbers, names and notes to remain text.
    if (typeof value === "string" && value && ["customerName", "phone", "email", "serviceType",
        "pickupAddress", "dropoffAddress", "additionalNotes", "operatorNotes", "requestId", "jobId"].indexOf(field) !== -1) {
      return "'" + value;
    }
    return value === null || value === undefined ? "" : sheetLiteral_(value);
  });
}

function findRowIndex_(rows, headerMap, job) {
  var jobIdIndex = findHeaderIndex_(headerMap, HEADER_ALIASES.jobId);
  var requestIdIndex = findHeaderIndex_(headerMap, HEADER_ALIASES.requestId);

  if (requestIdIndex < 0 || !isValidDashboardId_(job.requestId)) throw new Error("Missing Request ID.");
  var match = -1;
  rows.forEach(function(row, index) {
    if (row[requestIdIndex] !== job.requestId) return;
    if (match !== -1 || (row[jobIdIndex] && row[jobIdIndex] !== job.jobId)) {
      throw new Error("Duplicate or mismatched booking identity.");
    }
    match = index;
  });
  return match;
}

function getHeaderMap_(headers) {
  var map = {};

  headers.forEach(function(header, index) {
    if (header !== "" && !Object.prototype.hasOwnProperty.call(map, String(header))) {
      map[String(header)] = index;
    }
  });

  return map;
}

function findHeaderIndex_(headerMap, aliases) {
  for (var index = 0; index < aliases.length; index += 1) {
    if (Object.prototype.hasOwnProperty.call(headerMap, aliases[index])) {
      return headerMap[aliases[index]];
    }
  }

  return -1;
}

function findCanonicalField_(header) {
  var fields = Object.keys(HEADER_ALIASES);

  for (var index = 0; index < fields.length; index += 1) {
    var field = fields[index];
    if (HEADER_ALIASES[field].indexOf(header) !== -1) {
      return field;
    }
  }

  return null;
}

function mergeObjects_(base, override) {
  var merged = {};
  var source = base || {};
  var patch = override || {};

  CANONICAL_HEADERS.forEach(function(field) {
    if (Object.prototype.hasOwnProperty.call(patch, field) && patch[field] !== undefined && patch[field] !== null && patch[field] !== "") {
      merged[field] = patch[field];
      return;
    }

    if (Object.prototype.hasOwnProperty.call(patch, field) && (field === "depositLink" || field === "operatorNotes" || field === "balanceCollected" || field === "quoteTotal" || field === "depositAmount" || field === "balanceDue" || field === "actualDurationHours")) {
      merged[field] = patch[field];
      return;
    }

    merged[field] = source[field];
  });

  return merged;
}
