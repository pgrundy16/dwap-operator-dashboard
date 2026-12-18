var CONFIG = {
  bookingsSheetName: "Sheet1",
  jobsSheetName: "Jobs",
  doneRetentionDays: 30,
  statusDone: "DONE",
  statusConfirmed: "CONFIRMED",
  actions: {
    listJobs: "listJobs",
    sendDeposit: "sendDeposit",
    verifyDeposit: "verifyDeposit",
    confirmBooking: "confirmBooking",
    completeJob: "completeJob",
    updateBooking: "updateBooking",
    communication: "communication",
    markLost: "markLost",
    cancelBooking: "cancelBooking",
    correctTerminalReason: "correctTerminalReason",
  },
};

// Runtime configuration for a standalone Apps Script project. Values belong in
// Project Settings > Script Properties, never in source code.
function getConfig_() {
  var properties = PropertiesService.getScriptProperties();
  var config = {
    spreadsheetId: properties.getProperty("DASHBOARD_SPREADSHEET_ID"),
    leadCalendarId: properties.getProperty("LEAD_CALENDAR_ID"),
    jobsCalendarId: properties.getProperty("JOBS_CALENDAR_ID"),
    apiToken: properties.getProperty("DASHBOARD_API_TOKEN"),
    relayKey: properties.getProperty("DASHBOARD_RELAY_KEY"),
    scopeId: properties.getProperty("DASHBOARD_SCOPE_ID"),
  };

  return config;
}

function getDashboardSpreadsheet_() {
  var spreadsheetId = getConfig_().spreadsheetId;
  if (!spreadsheetId) throw new Error("Dashboard spreadsheet is not configured.");
  return SpreadsheetApp.openById(spreadsheetId);
}

function getTimezone_() {
  return "America/Toronto";
}
