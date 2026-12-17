function parseTorontoLocalDateTime_(dateString, timeString) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(timeString)) {
    throw new Error("Calendar requires a valid proposed date and time.");
  }
  var dateParts = dateString.split("-").map(Number);
  var timeParts = timeString.split(":").map(Number);
  var year = dateParts[0];
  var month = dateParts[1];
  var day = dateParts[2];
  var hour = timeParts[0];
  var minute = timeParts[1];
  var target = Date.UTC(year, month - 1, day, hour, minute);
  var normalized = new Date(target);
  if (normalized.getUTCFullYear() !== year || normalized.getUTCMonth() !== month - 1 ||
      normalized.getUTCDate() !== day || normalized.getUTCHours() !== hour || normalized.getUTCMinutes() !== minute) {
    throw new Error("Calendar requires a real calendar date and time.");
  }

  var possibleOffsets = {};
  [-12, 12].forEach(function(hoursFromTarget) {
    var sample = new Date(target + hoursFromTarget * 3600000);
    var offset = Utilities.formatDate(sample, "America/Toronto", "Z");
    var match = String(offset).match(/^([+-])(\d{2}):?(\d{2})$/);
    if (match) {
      var minutes = Number(match[2]) * 60 + Number(match[3]);
      possibleOffsets[(match[1] === "-" ? -1 : 1) * minutes] = true;
    }
  });

  var expectedLocal = dateString + " " + timeString;
  var candidates = [];
  Object.keys(possibleOffsets).forEach(function(offsetText) {
    var candidate = new Date(target - Number(offsetText) * 60000);
    if (Utilities.formatDate(candidate, "America/Toronto", "yyyy-MM-dd HH:mm") === expectedLocal &&
        !candidates.some(function(existing) { return existing.getTime() === candidate.getTime(); })) {
      candidates.push(candidate);
    }
  });

  if (candidates.length === 0) throw new Error("Calendar time does not exist in Toronto time (DST gap or invalid date).");
  if (candidates.length > 1) throw new Error("Calendar time is ambiguous in Toronto time (DST repeated hour).");
  return candidates[0];
}

function nowIso_() {
  return new Date().toISOString();
}

function addDaysIso_(isoString, days) {
  var date = parseDate_(isoString) || new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString();
}

function parseDate_(value) {
  if (!value) {
    return null;
  }

  if (Object.prototype.toString.call(value) === "[object Date]") {
    return isNaN(value.getTime()) ? null : new Date(value.getTime());
  }

  var date = new Date(value);
  return isNaN(date.getTime()) ? null : date;
}

function buildCombinedDateTime_(dateValue, timeValue) {
  var datePart = normalizeDateField_(dateValue);
  if (!datePart) {
    return null;
  }

  var timePart = normalizeTimeField_(timeValue) || "00:00";
  return parseDate_(datePart + "T" + timePart + ":00");
}

function formatDate_(date, pattern) {
  return Utilities.formatDate(date, getTimezone_(), pattern);
}
