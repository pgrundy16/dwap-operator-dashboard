// The intake workbook has two Status headers; the booking script owns the
// first one (column X in the supplied test schema). Do not update the later
// automation status column.
function writeBookingStatus_(job) {
  var sheet = getDashboardSpreadsheet_().getSheetByName(CONFIG.bookingsSheetName);
  if (!sheet || sheet.getLastRow() < 2 || !job.requestId) throw new Error("Booking intake row was not found; status was not updated.");
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var requestColumn = findHeaderIndex_(getHeaderMap_(headers), HEADER_ALIASES.requestId) + 1;
  var statusColumn = headers.indexOf("Status") + 1;
  if (!requestColumn || !statusColumn) throw new Error("Booking intake Sheet is missing Request ID or Status headers.");
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();
  var matches = [];
  rows.forEach(function(row, index) { if (String(row[requestColumn - 1] || "").trim() === job.requestId) matches.push(index + 2); });
  if (matches.length !== 1) throw new Error("Booking intake Request ID is missing or duplicated; status was not updated.");
  var range = sheet.getRange(matches[0], statusColumn);
  var oldValue = writableCell_(range).getValue();
  var snapshot = { range: range, value: oldValue, eventCells: [] };
  if ((job.status === "CONFIRMED" || job.status === "DONE") && job.calendarEventId) {
    var currentColumn = headers.indexOf("Booking Calendar Event ID") + 1;
    var leadColumn = headers.indexOf("Lead Calendar Event ID") + 1;
    if (!currentColumn || !job.leadCalendarEventId) throw new Error("Booking intake Sheet is missing the calendar identity mapping.");
    if (!leadColumn) {
      leadColumn = headers.length + 1;
      sheet.getRange(1, leadColumn).setValue("Lead Calendar Event ID");
    }
    [leadColumn, currentColumn].forEach(function(column) {
      var cell = sheet.getRange(matches[0], column);
      snapshot.eventCells.push({ range: cell, value: writableCell_(cell).getValue() });
    });
  }
  try {
    if (snapshot.eventCells.length) {
      snapshot.eventCells[0].range.setValue(sheetLiteral_(job.leadCalendarEventId));
      snapshot.eventCells[1].range.setValue(sheetLiteral_(job.calendarEventId));
      if (snapshot.eventCells[0].range.getValue() !== job.leadCalendarEventId || snapshot.eventCells[1].range.getValue() !== job.calendarEventId) throw new Error("Booking intake calendar identity could not be verified.");
    }
    range.setValue(sheetLiteral_(job.status));
    if (String(range.getValue()) !== job.status) throw new Error("Booking intake status could not be verified.");
  } catch (error) {
    try { restoreBookingStatus_(snapshot); } catch (rollbackError) { throw new Error("Booking intake status rollback failed; manual reconciliation required."); }
    throw error;
  }
  return snapshot;
}

function restoreBookingStatus_(snapshot) {
  (snapshot.eventCells || []).forEach(function(cell) {
    cell.range.setValue(sheetLiteral_(cell.value));
    if (cell.range.getValue() !== cell.value) throw new Error("Booking intake event identity rollback failed.");
  });
  snapshot.range.setValue(sheetLiteral_(snapshot.value));
  if (snapshot.range.getValue() !== snapshot.value) throw new Error("Booking intake status rollback failed.");
}

function writeBookingSchedule_(job, includeDuration) {
  if (!job.requestId) throw new Error("Booking schedule cannot be updated without a Request ID.");
  var spreadsheet = getDashboardSpreadsheet_();
  var sheet = spreadsheet.getSheetByName(CONFIG.bookingsSheetName);
  if (!sheet || sheet.getLastRow() < 2) throw new Error("Booking intake row was not found; schedule was not updated.");
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var headerMap = getHeaderMap_(headers);
  var requestIdColumn = findHeaderIndex_(headerMap, HEADER_ALIASES.requestId) + 1;
  var dateColumn = findHeaderIndex_(headerMap, HEADER_ALIASES.preferredDate) + 1;
  var timeColumn = findHeaderIndex_(headerMap, HEADER_ALIASES.preferredTime) + 1;
  var durationColumn = findHeaderIndex_(headerMap, HEADER_ALIASES.estimatedTimeHours) + 1;
  if (!requestIdColumn || !dateColumn || !timeColumn) {
    throw new Error("Booking intake Sheet is missing Request ID, date, or time headers.");
  }
  if (includeDuration && !durationColumn) throw new Error("Booking intake Sheet is missing the estimated duration header.");

  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();
  var matches = [];
  rows.forEach(function(row, index) {
    if (String(row[requestIdColumn - 1] || "").trim() === job.requestId) matches.push(index + 2);
  });
  if (matches.length !== 1) {
    throw new Error(matches.length ? "Duplicate Request ID in booking intake Sheet; schedule was not updated." : "Booking intake row was not found; schedule was not updated.");
  }

  var rowNumber = matches[0];
  var dateRange = sheet.getRange(rowNumber, dateColumn);
  var timeRange = sheet.getRange(rowNumber, timeColumn);
  var snapshot = {
    dateRange: dateRange,
    timeRange: timeRange,
    dateValue: writableCell_(dateRange).getValue(),
    timeValue: writableCell_(timeRange).getValue(),
    dateFormat: dateRange.getNumberFormat(),
    timeFormat: timeRange.getNumberFormat(),
    timeZone: spreadsheet.getSpreadsheetTimeZone ? spreadsheet.getSpreadsheetTimeZone() : getTimezone_(),
  };
  if (includeDuration) {
    snapshot.durationRange = sheet.getRange(rowNumber, durationColumn);
    snapshot.durationValue = writableCell_(snapshot.durationRange).getValue();
    snapshot.durationFormat = snapshot.durationRange.getNumberFormat();
  }

  try {
    dateRange.setNumberFormat("@");
    timeRange.setNumberFormat("@");
    dateRange.setValue(sheetLiteral_(job.preferredDate));
    timeRange.setValue(sheetLiteral_(job.preferredTime));
    if (snapshot.durationRange) {
      snapshot.durationRange.setNumberFormat("@");
      snapshot.durationRange.setValue(String(job.estimatedTimeHours) + "h");
      if (parseDurationHours_(snapshot.durationRange.getValue()) !== job.estimatedTimeHours) throw new Error("The booking Sheet did not preserve the estimated duration.");
      snapshot.durationRange.setNumberFormat(snapshot.durationFormat);
    }
    var savedDate = normalizeSpreadsheetDateCell_("preferredDate", dateRange.getValue(), snapshot.timeZone);
    var savedTime = normalizeSpreadsheetDateCell_("preferredTime", timeRange.getValue(), snapshot.timeZone);
    if (normalizeDateField_(savedDate) !== job.preferredDate || normalizeTimeField_(savedTime) !== job.preferredTime) {
      throw new Error("The booking Sheet did not preserve the proposed date and time.");
    }
    dateRange.setNumberFormat(snapshot.dateFormat);
    timeRange.setNumberFormat(snapshot.timeFormat);
  } catch (error) {
    try { restoreBookingSchedule_(snapshot); } catch (restoreError) {
      throw new Error("Booking Sheet schedule save failed and could not be rolled back; manually reconcile the intake row.");
    }
    throw error;
  }

  return snapshot;
}

function restoreBookingSchedule_(snapshot) {
  snapshot.dateRange.setNumberFormat("@");
  snapshot.timeRange.setNumberFormat("@");
  snapshot.dateRange.setValue(sheetLiteral_(snapshot.dateValue));
  snapshot.timeRange.setValue(sheetLiteral_(snapshot.timeValue));
  snapshot.dateRange.setNumberFormat(snapshot.dateFormat);
  snapshot.timeRange.setNumberFormat(snapshot.timeFormat);
  if (snapshot.durationRange) {
    snapshot.durationRange.setNumberFormat("@");
    snapshot.durationRange.setValue(sheetLiteral_(snapshot.durationValue));
    snapshot.durationRange.setNumberFormat(snapshot.durationFormat);
  }
}

function bookingPatchMatches_(persisted, expected, patch) {
  var fields = Object.keys(patch);
  if (patch.quoteTotal !== undefined || patch.depositAmount !== undefined) fields.push("balanceDue");
  return fields.every(function(field) {
    var left = persisted[field] === undefined ? null : persisted[field];
    var right = expected[field] === undefined ? null : expected[field];
    return left === right;
  });
}
