/**
 * ISOLATED TEST COPY. Use synthetic bookings and test-only Script Properties.
 * Customer email, internal email, and Twilio sending are intentionally disabled.
 * Do not deploy this against a production Sheet or calendar.
 */
function getConfig_() {
  const props = PropertiesService.getScriptProperties();

  const cfg = {
    SHEET_ID: props.getProperty("TEST_SHEET_ID"),
    SHEET_TAB_NAME: "Sheet1",
    BOOKINGS_CALENDAR_ID: props.getProperty("TEST_BOOKINGS_CALENDAR_ID"),
    BOOKING_WEBHOOK_TOKEN: props.getProperty("TEST_BOOKING_WEBHOOK_TOKEN"),
  };

  if (!cfg.SHEET_ID) throw new Error("Missing Script Property: TEST_SHEET_ID");
  if (!cfg.BOOKINGS_CALENDAR_ID) throw new Error("Missing Script Property: TEST_BOOKINGS_CALENDAR_ID");
  if (!cfg.BOOKING_WEBHOOK_TOKEN) throw new Error("Missing Script Property: TEST_BOOKING_WEBHOOK_TOKEN");

  return cfg;
}

/**
 * Expected payload shape (example):
 * {
 *  serviceType: "move" | "junk" | "delivery",
 *  contact: { fullName, phone, email },
 *  preferred: { date: "YYYY-MM-DD", time: "HH:mm" },
 *  estimatedDurationMinutes: 120, // optional; delivery can omit
 *  helpersNeeded: 1 | 2,
 *  addresses: {
 *    pickup: { formattedAddress, placeId, lat, lng },
 *    dropoff?: { formattedAddress, placeId, lat, lng }
 *  },
 *  access: { elevatorAtPickup, elevatorAtDropoff, stairsInvolved },
 *  details: { ...serviceSpecificFields },
 *  additionalNotes?: string,
 *  clientSubmittedAt?: string,
 *  gclid?: string
 * }
 */
function literalIntakeCell(value) {
  return typeof value === "string" && value ? "'" + value : value;
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const CONFIG = getConfig_();
    const payload = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    const token = String(payload.testToken || "");
    if (token !== CONFIG.BOOKING_WEBHOOK_TOKEN) {
      throw new Error("Unauthorized");
    }
    delete payload.testToken;
    validatePayload(payload);

    const requestId = Utilities.getUuid();
    const now = new Date();

    // 1) Append to Sheet
    const sheet = SpreadsheetApp.openById(CONFIG.SHEET_ID).getSheetByName(CONFIG.SHEET_TAB_NAME);
    if (!sheet) throw new Error("Sheet tab not found: " + CONFIG.SHEET_TAB_NAME);

    const rowValues = buildRowValues(CONFIG, payload, requestId, now);
    lock.waitLock(20000);
    const lastRow = sheet.getLastRow() + 1;
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    if (headers[24] !== "Request ID" || headers[25] !== "Booking Calendar Event ID" || headers[29] !== "Lead Source") {
      throw new Error("Check intake columns Y, Z and AD.");
    }
    // Leave automation columns AA–AC and AE–AF untouched. Date/time
    // use the workbook's normal date parsing after strict validation.
    const owned = rowValues.slice(0, 25).map((value, index) =>
      index === 1 || index === 2 ? value : literalIntakeCell(value));
    sheet.getRange(lastRow, 1, 1, owned.length).setValues([owned]);
    sheet.getRange(lastRow, 30).setValue(rowValues[29]);

    // 2) Create booking event in Bookings calendar
    const eventId = createBookingsCalendarEvent(CONFIG, payload, requestId);

    // 3) Update the just-appended row with event ID (optional)
    sheet.getRange(lastRow, 26).setValue(literalIntakeCell(eventId));
    SpreadsheetApp.flush();

    return jsonResponse({ ok: true, requestId, eventId });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function validatePayload(p) {
  if (!p) throw new Error("Missing payload.");
  if (!p.serviceType) throw new Error("Missing serviceType.");
  if (!p.contact?.fullName || !p.contact?.phone || !p.contact?.email) throw new Error("Missing contact info.");
  const date = p.preferred?.date, time = p.preferred?.time;
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      typeof time !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) ||
      new Date(date + "T00:00:00Z").toISOString().slice(0, 10) !== date) {
    throw new Error("Invalid preferred date/time.");
  }
  if (!p.addresses?.pickup?.placeId) throw new Error("Pickup address must be selected from Google.");
  if ((p.serviceType === "move" || p.serviceType === "delivery") && !p.addresses?.dropoff?.placeId) {
    throw new Error("Dropoff address must be selected from Google.");
  }
}

function buildRowValues(CONFIG, p, requestId, now) {
  const pickup = p.addresses.pickup;
  const dropoff = p.addresses.dropoff;

  const serviceType = String(p.serviceType).toUpperCase();
  const preferredDate = p.preferred.date;
  const preferredTime = p.preferred.time;

  const durationMinutes = computeDurationMinutes(p);
  const estimatedTimeDisplay = durationMinutes ? `${Math.round(durationMinutes / 60)}h` : "";

  const addressesSummary = dropoff?.formattedAddress
    ? `${pickup.formattedAddress} -> ${dropoff.formattedAddress}`
    : pickup.formattedAddress;

  const gclid = ""; // Never copy real ad click identifiers into a test workbook.
  const leadSource = "Test";

  // IMPORTANT: this array must match your Sheet headers order.
  // If you change headers, update this array accordingly.
  return [
    serviceType,
    preferredDate,
    preferredTime,
    estimatedTimeDisplay,
    p.helpersNeeded ?? "",
    addressesSummary,

    p.contact.fullName,
    p.contact.phone,
    p.contact.email,

    pickup.formattedAddress,
    pickup.placeId,
    pickup.lat ?? "",
    pickup.lng ?? "",

    dropoff?.formattedAddress ?? "",
    dropoff?.placeId ?? "",
    dropoff?.lat ?? "",
    dropoff?.lng ?? "",

    p.access?.elevatorAtPickup ?? "",
    p.access?.elevatorAtDropoff ?? "",
    p.access?.stairsInvolved ?? "",

    // service-specific details (add columns here as needed)
    JSON.stringify(p.details || {}),

    p.additionalNotes ?? "",

    p.clientSubmittedAt ?? "",
    "NEW",
    requestId,
    "", // Booking Calendar Event ID placeholder (we fill it after)
    "", // AA
    "", // AB
    "", // AC
    leadSource, // AD: Lead Source
    "", // AE
    gclid // AF: gclid
  ];
}

function computeDurationMinutes(p) {
  // Delivery default = 2 hours
  if (p.serviceType === "delivery") return 120;
  // Otherwise use estimatedDurationMinutes if provided
  if (typeof p.estimatedDurationMinutes === "number") return p.estimatedDurationMinutes;
  return null;
}

function createBookingsCalendarEvent(CONFIG, p, requestId) {
  const cal = CalendarApp.getCalendarById(CONFIG.BOOKINGS_CALENDAR_ID);
  if (!cal) throw new Error("Bookings calendar not found.");

  const start = parseLocalDateTime(p.preferred.date, p.preferred.time);
  const durationMin = computeDurationMinutes(p) || 120;
  const end = new Date(start.getTime() + durationMin * 60 * 1000);

  const pickup = p.addresses.pickup.formattedAddress;
  const dropoff = p.addresses.dropoff?.formattedAddress || "";
  const title = `[NEW] ${String(p.serviceType).toUpperCase()} — ${p.contact.fullName}`;
  const description =
    `Request ID: ${requestId}\n` +
    `Phone: ${p.contact.phone}\n` +
    `Email: ${p.contact.email}\n` +
    `Pickup: ${pickup}\n` +
    (dropoff ? `Dropoff: ${dropoff}\n` : "") +
    `Helpers: ${p.helpersNeeded ?? ""}\n` +
    `Notes: ${p.additionalNotes ?? ""}\n`;

  const event = cal.createEvent(title, start, end, {
    description: description.replace(/(\r\n?|\n)(?=(?:DWAP-Request-ID|Request ID):)/g, "$1  "),
  });
  return event.getId();
}

function parseLocalDateTime(dateStr, timeStr) {
  // dateStr: YYYY-MM-DD, timeStr: HH:mm
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = timeStr.split(":").map(Number);
  return new Date(y, m - 1, d, hh, mm, 0);
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
