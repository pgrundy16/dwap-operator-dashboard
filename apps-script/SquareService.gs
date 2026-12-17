// Square billing uses a separate Jobs cell and never changes lifecycle/Calendar state.
function squareConfig_() {
  var p = PropertiesService.getScriptProperties();
  var c = { environment: p.getProperty("SQUARE_ENVIRONMENT"), token: p.getProperty("SQUARE_SANDBOX_ACCESS_TOKEN"), locationId: p.getProperty("SQUARE_SANDBOX_LOCATION_ID") };
  if (c.environment !== "sandbox" || !c.token || !c.locationId) throw new Error("Square billing is not configured for Sandbox.");
  return c;
}

function squareId_(value) {
  return typeof value === "string" && /^[A-Za-z0-9_:-]{1,192}$/.test(value);
}

function squareRead_(config, path, body) {
  var operation = "PROVIDER_REQUEST";
  if (body !== undefined) {
    operation = path === "customers" ? "CREATE_CUSTOMER" : path === "orders" ? "CREATE_ORDER" : path === "invoices" ? "CREATE_INVOICE" : /\/publish$/.test(path) ? "PUBLISH_INVOICE" : operation;
  } else {
    operation = path === "locations" ? "LIST_LOCATIONS" : path.indexOf("invoices?") === 0 ? "LIST_INVOICES" : path.indexOf("invoices/") === 0 ? "GET_INVOICE" : path.indexOf("orders/") === 0 ? "GET_ORDER" : path.indexOf("payments/") === 0 ? "GET_PAYMENT" : path.indexOf("refunds/") === 0 ? "GET_REFUND" : operation;
  }
  if (operation === "PROVIDER_REQUEST" || path.length > 4096) throw new Error("Square billing response is invalid.");
  var status = "UNAVAILABLE", code = "TRANSPORT_ERROR", dueDateRejected = false;
  try {
    var options = { method: body === undefined ? "get" : "post", muteHttpExceptions: true, followRedirects: false,
      headers: { Authorization: "Bearer " + config.token, "Square-Version": "2026-11-18", Accept: "application/json" } };
    if (body !== undefined) { options.contentType = "application/json"; options.payload = JSON.stringify(body); }
    var response = UrlFetchApp.fetch("https://connect.squareupsandbox.com/v2/" + path, options);
    var responseStatus = response.getResponseCode();
    if (Number.isInteger(responseStatus) && responseStatus >= 100 && responseStatus <= 599) status = responseStatus;
    var data;
    try {
      var raw = response.getContentText();
      if (typeof raw !== "string" || raw.length > 1024 * 1024) throw new Error("provider");
      data = JSON.parse(raw);
    }
    catch (error) { code = "MALFORMED_RESPONSE"; throw new Error("provider"); }
    if (status === "UNAVAILABLE" || status < 200 || status >= 300 || (data && data.errors)) {
      // Never echo Square detail/field values, raw bodies, URLs or exceptions.
      var providerCode = data && Array.isArray(data.errors) && data.errors[0] && data.errors[0].code;
      var providerError = data && Array.isArray(data.errors) && data.errors[0];
      dueDateRejected = operation === "CREATE_INVOICE" && status === 400 && providerCode === "BAD_REQUEST" && providerError.field === "invoice.payment_requests" && providerError.detail === "Due on date must be on or after scheduled date";
      var safeCodes = ["UNAUTHORIZED", "ACCESS_TOKEN_EXPIRED", "ACCESS_TOKEN_REVOKED", "INSUFFICIENT_SCOPES", "FORBIDDEN", "NOT_FOUND", "BAD_REQUEST", "INVALID_VALUE", "MISSING_REQUIRED_PARAMETER", "INVALID_EMAIL_ADDRESS", "INVALID_LOCATION", "INVALID_LOCATION_ID", "IDEMPOTENCY_KEY_REUSED", "VERSION_MISMATCH", "RATE_LIMITED", "INTERNAL_SERVER_ERROR", "SERVICE_UNAVAILABLE"];
      code = safeCodes.indexOf(providerCode) !== -1 ? providerCode : "PROVIDER_REJECTED";
      throw new Error("provider");
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) { code = "MALFORMED_RESPONSE"; throw new Error("provider"); }
    return data;
  } catch (error) {
    if (status === "UNAVAILABLE" && /(?:required permissions|authorization is required|permission to call.*(?:UrlFetchApp|fetch))/i.test(String(error.message || ""))) code = "SCRIPT_AUTHORIZATION_REQUIRED";
    var failure = new Error("Square billing provider request failed: " + operation + " / HTTP " + status + " / " + code + ".");
    failure.squareDueDateRejected = dueDateRejected;
    throw failure;
  }
}

// Run manually from the Apps Script editor. No customer/invoice/payment writes.
function diagnoseSquareSandboxConnection() {
  // Keep this outside the catch: the editor must be able to present Google's
  // missing-consent prompt instead of converting it into a billing error.
  ScriptApp.requireScopes(ScriptApp.AuthMode.FULL, ["https://www.googleapis.com/auth/script.external_request"]);
  var result;
  try {
    var config = squareConfig_();
    var data = squareRead_(config, "locations");
    if (!Array.isArray(data.locations)) throw new Error("Square billing response is invalid.");
    var location = data.locations.filter(function(item) { return item.id === config.locationId; })[0];
    result = { ok: Boolean(location && location.currency === "CAD" && location.country === "CA"),
      squareReached: true, configuredLocationFound: Boolean(location),
      canadianCadLocation: Boolean(location && location.currency === "CAD" && location.country === "CA") };
  } catch (error) {
    result = { ok: false, error: /^Square billing (?:provider request failed:|is not configured for Sandbox\.|response is invalid\.)/.test(error.message) ? error.message : "Square connection check failed." };
  }
  // Deliberately omit all tokens, IDs, contacts, paths and raw provider responses.
  Logger.log(JSON.stringify(result));
  return result;
}

function squareMoney_(money) {
  var amount = DashboardContracts.squareCad(money);
  if (amount === null) throw new Error("Square billing response is invalid.");
  return amount;
}
