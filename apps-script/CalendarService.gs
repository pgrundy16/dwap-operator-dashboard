// CalendarApp uses iCalendar IDs. The Calendar API can distinguish a
// cancelled tombstone from an active event even when a direct lookup finds it.
function leadEventStatus_(icalId) {
  var result;
  try {
    result = Calendar.Events.list(getConfig_().leadCalendarId, {
      iCalUID: icalId, showDeleted: true, maxResults: 2,
    });
  } catch (error) {
    throw new Error("Lead calendar status could not be verified. Check the test Calendar service and permissions, then retry.");
  }
  if (!result || (result.items !== undefined && !Array.isArray(result.items)) ||
      (result.items === undefined && result.kind !== "calendar#events") || result.nextPageToken) {
    throw new Error("Lead calendar status is ambiguous. Reconcile manually before confirming.");
  }
  var items = result.items || [];
  if (items.length > 1) throw new Error("Lead calendar status is ambiguous. Reconcile manually before confirming.");
  if (!items.length) return "missing";
  var item = items[0];
  if (!item || item.recurringEventId || (item.recurrence && item.recurrence.length)) {
    throw new Error("Lead calendar status is ambiguous. Reconcile manually before confirming.");
  }
  if (item.status === "cancelled") return "cancelled";
  if (item.status === "confirmed" || item.status === "tentative") return "active";
  throw new Error("Lead calendar status is ambiguous. Reconcile manually before confirming.");
}

function jobsEventStatus_(icalId) {
  var config = getConfig_();
  if (!config.jobsCalendarId) throw new Error("Calendar synchronization is not configured.");
  var result;
  try { result = Calendar.Events.list(config.jobsCalendarId, { iCalUID: icalId, showDeleted: true, maxResults: 2 }); }
  catch (error) { throw new Error("Jobs calendar status could not be verified. Retry cancellation."); }
  if (!result || (result.items !== undefined && !Array.isArray(result.items)) || result.nextPageToken ||
      (result.items === undefined && result.kind !== "calendar#events")) throw new Error("Jobs calendar status is ambiguous. Reconcile manually.");
  var items = result.items || [];
  if (items.length > 1) throw new Error("Jobs calendar status is ambiguous. Reconcile manually.");
  if (!items.length) return "missing";
  if (!items[0] || items[0].recurringEventId || (items[0].recurrence && items[0].recurrence.length)) throw new Error("Jobs calendar status is ambiguous. Reconcile manually.");
  if (items[0].status === "cancelled") return "cancelled";
  if (items[0].status === "confirmed" || items[0].status === "tentative") return "active";
  throw new Error("Jobs calendar status is ambiguous. Reconcile manually.");
}

function removeTerminalEvent_(job, type) {
  var id = type === "lead" ? job.leadCalendarEventId : job.calendarEventId;
  if (!id) {
    if (type === "jobs") throw new Error("Cancellation requires the saved Jobs calendar event ID.");
    throw new Error("Lost lead requires the saved lead calendar event ID.");
  }
  var status = type === "lead" ? leadEventStatus_(id) : jobsEventStatus_(id);
  if (status !== "active") return;
  var calendar = type === "lead" ? getLeadCalendar_() : getJobsCalendar_();
  var event = calendar.getEventById(id);
  if (!event || !(type === "lead" ? leadEventHasRequestId_(event, job.requestId) : eventHasRequestIdMarker_(event, job.requestId))) {
    throw new Error("Terminal calendar event does not match this Request ID. Reconcile manually.");
  }
  event.deleteEvent();
  if ((type === "lead" ? leadEventStatus_(id) : jobsEventStatus_(id)) === "active") {
    throw new Error("Terminal calendar event is still active. Retry the transition.");
  }
}

function getJobsCalendar_() {
  var calendarId = getConfig_().jobsCalendarId;
  if (!calendarId) throw new Error("Calendar synchronization is not configured.");
  var calendar = CalendarApp.getCalendarById(calendarId);
  if (!calendar) throw new Error("Calendar for Jobs was not found or access was denied.");
  return calendar;
}

function getLeadCalendar_() {
  var calendarId = getConfig_().leadCalendarId;
  if (!calendarId) throw new Error("Lead calendar synchronization is not configured.");
  var calendar = CalendarApp.getCalendarById(calendarId);
  if (!calendar) throw new Error("Lead calendar was not found or access was denied.");
  return calendar;
}

function calendarPeriod_(job) {
  var start = parseTorontoLocalDateTime_(job.preferredDate, job.preferredTime);
  var hours = parseNumber_(job.estimatedTimeHours);
  if (!DashboardContracts.hours(hours, 24)) {
    throw new Error("Calendar requires a valid estimated duration (0–24 hours).");
  }
  return { start: start, end: new Date(start.getTime() + hours * 3600000) };
}

function findJobsEvent_(calendar, job) {
  if (job.calendarEventId) {
    var direct = calendar.getEventById(job.calendarEventId);
    if (!direct) throw new Error("Calendar event ID is stored but the event is missing. Reconcile manually.");
    if (jobsEventStatus_(job.calendarEventId) !== "active" || !eventHasRequestIdMarker_(direct, job.requestId)) {
      throw new Error("Stored Calendar event does not match this Request ID. Reconcile manually.");
    }
    return direct;
  }
  // Recover an event created before a failed Sheet write, but only if it has
  // our exact stable Request ID marker. Never reuse an intake-calendar event.
  if (!job.requestId) throw new Error("Calendar requires a stable Request ID.");
  var period = calendarPeriod_(job);
  var start = new Date(period.start.getTime() - 14 * 86400000);
  var end = new Date(period.end.getTime() + 14 * 86400000);
  var matches = calendar.getEvents(start, end).filter(function(event) {
    return eventHasRequestIdMarker_(event, job.requestId);
  });
  if (matches.length > 1) throw new Error("Calendar has duplicate events for this Request ID. Manual reconciliation required.");
  return matches[0] || null;
}

function calendarAlternatives_(calendar, start, durationMs, excludedEventId) {
  var result = [];
  for (var n = 1; n <= 24 && result.length < 3; n++) {
    var candidate = new Date(start.getTime() + n * 30 * 60000);
    var end = new Date(candidate.getTime() + durationMs);
    var candidateText = Utilities.formatDate(candidate, "America/Toronto", "yyyy-MM-dd HH:mm");
    var localDate = candidateText.slice(0, 10);
    var localTime = candidateText.slice(11, 16);
    var uniqueLocalCandidate = false;
    try {
      uniqueLocalCandidate = parseTorontoLocalDateTime_(localDate, localTime).getTime() === candidate.getTime();
    } catch (error) {
      uniqueLocalCandidate = false;
    }
    if (uniqueLocalCandidate && !calendar.getEvents(candidate, end).some(function(e) {
      return e.getId() !== excludedEventId;
    })) {
      result.push(candidateText);
    }
  }
  return result;
}

function assertCalendarAvailable_(calendar, start, end, excludedEventId) {
  var busy = calendar.getEvents(start, end).some(function(event) {
    return event.getId() !== excludedEventId;
  });
  if (busy) {
    var alternatives = calendarAlternatives_(calendar, start, end.getTime() - start.getTime(), excludedEventId);
    throw new Error("Calendar conflict: time is unavailable." +
      (alternatives.length ? " Suggested alternatives (Toronto): " + alternatives.join(", ") : " No nearby alternatives found."));
  }
}

function createCalendarEvent_(job, calendar, period) {
  calendar = calendar || getJobsCalendar_();
  period = period || calendarPeriod_(job);
  var details = calendarEventDetails_(job);
  return calendar.createEvent(details.title, period.start, period.end, {
    description: details.description,
    location: details.location,
  });
}

function calendarEventDetails_(job) {
  var description = [
    "DWAP-Request-ID: " + job.requestId,
    "Job ID: " + (job.jobId || ""),
    "Request ID: " + (job.requestId || ""),
    "Customer: " + (job.customerName || ""),
    "Phone: " + (job.phone || ""),
    "Email: " + (job.email || ""),
    "Pickup: " + (job.pickupAddress || ""),
    "Dropoff: " + (job.dropoffAddress || ""),
    "Helpers: " + (job.helpersNeeded || ""),
    "Estimated duration (hours): " + (job.estimatedTimeHours || ""),
    "Quote: " + (job.quoteTotal === null || job.quoteTotal === undefined ? "" : job.quoteTotal),
    "Balance Due: " + (job.balanceDue === null || job.balanceDue === undefined ? "" : job.balanceDue),
    "Notes: " + (job.additionalNotes || ""),
    "Operator Notes: " + (job.operatorNotes || ""),
  ].map(function(line) { return line.replace(/\r\n?|\n/g, "\n  "); }).join("\n");
  return {
    title: [job.serviceType || "Job", "-", job.customerName || job.jobId].join(" "),
    description: description,
    location: job.pickupAddress || job.dropoffAddress || "",
  };
}

// Only the generated header is authoritative. Legacy events use the same
// first line. Never search customer-controlled body lines for a match.
function calendarIdentity_(event, requestId, prefix) {
  if (!isValidDashboardId_(requestId)) return false;
  var lines = String(event.getDescription() || "").split(/\r\n?|\n/);
  if (lines[0] !== prefix + requestId) return false;
  var ambiguous = lines.slice(1).some(function(line, index) {
    if (prefix === "DWAP-Request-ID: " && index === 1 && line === "Request ID: " + requestId) return false;
    return /^(DWAP-Request-ID|Request ID):/.test(line);
  });
  if (ambiguous) throw new Error("Calendar identity is ambiguous. Reconcile manually.");
  return true;
}

function eventHasRequestIdMarker_(event, requestId) {
  return calendarIdentity_(event, requestId, "DWAP-Request-ID: ");
}

function leadEventHasRequestId_(event, requestId) {
  return calendarIdentity_(event, requestId, "Request ID: ");
}

function snapshotCalendarEvent_(event) {
  return {
    start: event.getStartTime(),
    end: event.getEndTime(),
    title: event.getTitle(),
    description: event.getDescription(),
    location: event.getLocation(),
    color: event.getColor(),
  };
}

function applyCalendarEvent_(event, job, period) {
  var details = calendarEventDetails_(job);
  event.setTime(period.start, period.end);
  event.setTitle(details.title);
  event.setDescription(details.description);
  event.setLocation(details.location);
}

function restoreCalendarEvent_(event, snapshot) {
  event.setTime(snapshot.start, snapshot.end);
  event.setTitle(snapshot.title);
  event.setDescription(snapshot.description);
  event.setLocation(snapshot.location);
}

function restoreJobsEventColor_(event, color) {
  // CalendarApp uses color code 0 to clear the event's color override.
  var expected = color || "0";
  if ((event.getColor() || "0") === expected) return;
  event.setColor(expected);
  if ((event.getColor() || "0") !== expected) throw new Error("Calendar color rollback could not be verified.");
}
