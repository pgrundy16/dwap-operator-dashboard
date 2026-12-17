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

function billingJob_(requestId) {
  var spreadsheet = getDashboardSpreadsheet_();
  var intake = readSheetRows_(spreadsheet, CONFIG.bookingsSheetName).filter(function(row) { return row.requestId === requestId; });
  var jobs = readSheetRows_(spreadsheet, CONFIG.jobsSheetName);
  var matches = jobs.filter(function(row) { return row.requestId === requestId; });
  if (intake.length !== 1 || matches.length !== 1 || !consistentOverlay_(intake[0], matches[0])) {
    throw new Error("Square billing requires one intake and Jobs identity.");
  }
  // Use raw rows so late refunds can reconcile archived DONE jobs.
  return normalizeJobRecord_(mergeObjects_(intake[0], matches[0]));
}

function billingAmounts_(job, allowTerminal) {
  if ((["DEPOSIT_SENT", "CONFIRMED", "DONE"].indexOf(job.status) === -1 && !(allowTerminal && ["LOST", "CANCELLED"].indexOf(job.status) !== -1)) ||
      !isValidMoneyAmount_(job.quoteTotal) || job.quoteTotal <= 0 || !isValidMoneyAmount_(job.depositAmount) || job.depositAmount > job.quoteTotal) {
    throw new Error("Square billing requires a recorded quote and supported status.");
  }
  var quote = Math.round(job.quoteTotal * 100), deposit = Math.round(job.depositAmount * 100);
  if (job.requestId.length > 40) throw new Error("Square billing identity or amounts do not match.");
  if (job.squareBilling && job.squareBilling.intent && (job.squareBilling.intent.quoteCents !== quote || job.squareBilling.intent.depositCents !== deposit)) {
    throw new Error("Square billing amounts are locked; reconcile the existing invoice.");
  }
  return { quote: quote, deposit: deposit, balance: quote - deposit };
}

function saveBilling_(job, state) {
  try {
    var sheet = getDashboardSpreadsheet_().getSheetByName(CONFIG.jobsSheetName);
    var values = sheet.getDataRange().getValues(), headers = values[0];
    var idColumn = findHeaderIndex_(getHeaderMap_(headers), HEADER_ALIASES.requestId);
    var matches = [];
    values.slice(1).forEach(function(row, index) { if (row[idColumn] === job.requestId) matches.push(index + 2); });
    if (idColumn < 0 || matches.length !== 1) throw new Error("identity");
    var column = headers.indexOf("squareBilling");
    if (column < 0) { column = headers.length; sheet.getRange(1, column + 1, 1, 1).setValues([["squareBilling"]]); }
    writableCell_(sheet.getRange(matches[0], column + 1, 1, 1)).setValues([[JSON.stringify(state)]]);
    var persisted = billingJob_(job.requestId);
    if (JSON.stringify(persisted.squareBilling) !== JSON.stringify(state)) throw new Error("readback");
    return persisted;
  } catch (error) { throw new Error("Square billing save is uncertain; reload and reconcile."); }
}

function billingHash_(value) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value, Utilities.Charset.UTF_8).map(function(b) { return ("0" + ((b + 256) % 256).toString(16)).slice(-2); }).join("");
}

function billingDueDates_(job, config) {
  var data = squareRead_(config, "locations");
  if (!Array.isArray(data.locations)) throw new Error("Square billing response is invalid.");
  var location = data.locations.filter(function(item) { return item.id === config.locationId; })[0];
  if (!location || location.country !== "CA" || location.currency !== "CAD" || typeof location.timezone !== "string" || !location.timezone) throw new Error("Square billing identity or amounts do not match.");
  var now = new Date(), today;
  try {
    // Square supplies the invoice timezone from the location. Also guard the
    // UTC scheduled-date boundary while Toronto is still on the prior day.
    today = [Utilities.formatDate(now, "America/Toronto", "yyyy-MM-dd"), Utilities.formatDate(now, location.timezone, "yyyy-MM-dd"), now.toISOString().slice(0, 10)].sort().pop();
  } catch (error) { throw new Error("Square billing response is invalid."); }
  return { depositDueDate: today, balanceDueDate: /^\d{4}-\d{2}-\d{2}$/.test(job.preferredDate) && job.preferredDate > today ? job.preferredDate : today, locationTimezone: location.timezone };
}

function billingIntent_(job, config, amounts) {
  var dates = billingDueDates_(job, config);
  return { quoteCents: amounts.quote, depositCents: amounts.deposit, depositDueDate: dates.depositDueDate, balanceDueDate: dates.balanceDueDate, locationTimezone: dates.locationTimezone,
    key: billingHash_("dwap-billing-v1|sandbox|" + config.locationId + "|" + job.requestId).slice(0, 36),
    contactHash: billingHash_(job.customerName + "|" + job.email), createdAt: nowIso_() };
}

function billingState_(job, config, amounts) {
  var state = job.squareBilling || {};
  if (state.schemaVersion && (state.schemaVersion !== 1 || state.environment !== "sandbox" || state.requestId !== job.requestId || state.locationId !== config.locationId)) throw new Error("Square billing identity or amounts do not match.");
  if (!state.schemaVersion) state = { schemaVersion: 1, environment: "sandbox", source: "square", requestId: job.requestId, locationId: config.locationId, intent: billingIntent_(job, config, amounts), eventIds: [], paymentIds: [] };
  return state;
}

function handleBilling_(payload) {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var job = billingJob_(payload.requestId), reconcileOnly = payload.action === "reconcileBilling";
    if (!reconcileOnly) assertNoPendingTerminal_(job);
    var amounts = billingAmounts_(job, reconcileOnly);
    if (reconcileOnly && (!job.squareBilling || !job.squareBilling.invoiceId)) throw new Error("Square billing requires an associated invoice.");
    var config = squareConfig_();
    var state = billingState_(job, config, amounts);
    try {
      if (payload.action === "createBilling") {
        if (!state.invoiceId) {
          if (job.depositPaid || job.balanceCollected || (job.squareDepositEvidence && job.squareDepositEvidence.paymentId)) throw new Error("Square billing existing payment needs invoice recovery.");
          if (!job.customerName || job.customerName.length > 300 || typeof job.email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(job.email) || job.email.length > 254) throw new Error("Square billing requires a saved customer name and email.");
          if (state.intent.contactHash !== billingHash_(job.customerName + "|" + job.email) || isNaN(Date.parse(state.intent.createdAt))) throw new Error("Square billing creation needs manual recovery.");
          if (Date.now() - Date.parse(state.intent.createdAt) > 3600000) recoverBillingOrder_(job, state, config, amounts);
          if (!state.invoiceId) {
            // Intent must survive readback BEFORE any externally visible creation.
            saveBilling_(job, state);
            if (!state.customerId) {
              var customer = squareRead_(config, "customers", { idempotency_key: state.intent.key + "-c", reference_id: job.requestId, given_name: job.customerName, email_address: job.email }).customer;
              if (!customer || !squareId_(customer.id) || customer.reference_id !== job.requestId) throw new Error("Square billing response is invalid.");
              state.customerId = customer.id; saveBilling_(job, state);
            }
            if (!state.orderId) {
              var order = squareRead_(config, "orders", { idempotency_key: state.intent.key + "-o", order: { location_id: config.locationId, reference_id: job.requestId, customer_id: state.customerId,
                line_items: [{ name: "Booking " + job.requestId, quantity: "1", base_price_money: { amount: amounts.quote, currency: "CAD" } }] } }).order;
              validateBillingOrder_(order, job, config, amounts);
              state.orderId = order.id; saveBilling_(job, state);
            }
            var created = createBillingInvoice_(job, state, config, amounts);
            if (!created || !squareId_(created.id) || created.order_id !== state.orderId || created.location_id !== config.locationId) throw new Error("Square billing response is invalid.");
            state.invoiceId = created.id; saveBilling_(job, state);
          }
        }
        var current = squareRead_(config, "invoices/" + encodeURIComponent(state.invoiceId)).invoice;
        validateBillingInvoice_(current, state, config, amounts);
        if (current.status === "DRAFT") {
          validateBillingOrder_(squareRead_(config, "orders/" + encodeURIComponent(state.orderId)).order, job, config, amounts);
          // Never publish an externally modified draft that could email or charge a customer.
          if (current.delivery_method !== "SHARE_MANUALLY" || current.scheduled_at || current.payment_requests.some(function(r) { return (r.automatic_payment_source && r.automatic_payment_source !== "NONE") || (r.reminders || []).length || r.tipping_enabled; })) throw new Error("Square billing identity or amounts do not match.");
          squareRead_(config, "invoices/" + encodeURIComponent(state.invoiceId) + "/publish", { version: current.version, idempotency_key: state.intent.key + "-p" });
        }
      } else if (payload.action === "linkBilling") {
        if (state.invoiceId && state.invoiceId !== payload.invoiceId) throw new Error("Square billing invoice cannot be replaced.");
        // Validate every provider relationship before storing the recovery association.
        var invoice = squareRead_(config, "invoices/" + encodeURIComponent(payload.invoiceId)).invoice;
        if (!invoice || !squareId_(invoice.order_id)) throw new Error("Square billing response is invalid.");
        var linkedOrder = squareRead_(config, "orders/" + encodeURIComponent(invoice.order_id)).order;
        validateBillingOrder_(linkedOrder, job, config, amounts);
        if ((state.orderId && state.orderId !== linkedOrder.id) || (state.customerId && state.customerId !== invoice.primary_recipient?.customer_id)) throw new Error("Square billing identity or amounts do not match.");
        state.orderId = linkedOrder.id; state.customerId = invoice.primary_recipient && invoice.primary_recipient.customer_id; state.invoiceId = invoice.id;
        // An existing invoice has its own schedule. Freeze that schedule on
        // first association; later provider changes must fail validation.
        if (!job.squareBilling || !job.squareBilling.intent) {
          var requests = Array.isArray(invoice.payment_requests) ? invoice.payment_requests : [];
          var depositRequest = requests.filter(function(r) { return r.request_type === "DEPOSIT"; })[0];
          var balanceRequest = requests.filter(function(r) { return r.request_type === "BALANCE"; })[0];
          state.intent.depositDueDate = depositRequest ? depositRequest.due_date : balanceRequest && balanceRequest.due_date;
          state.intent.balanceDueDate = balanceRequest && balanceRequest.due_date;
          state.intent.scheduleSource = "linked-invoice";
        }
        validateBillingInvoice_(invoice, state, config, amounts);
        if (job.squareDepositEvidence && job.squareDepositEvidence.paymentId) {
          var prior = squareRead_(config, "payments/" + encodeURIComponent(job.squareDepositEvidence.paymentId)).payment;
          if (!prior || prior.order_id !== state.orderId) throw new Error("Square billing standalone deposit needs invoice recovery.");
        }
        // Reconciliation below proves the full association before its first save.
      }
      if (!state.invoiceId) throw new Error("Square billing requires an associated invoice.");
      return reconcileBilling_(job, state, config, amounts);
    } catch (error) {
      // Keep financial evidence as an as-of snapshot and make failed recovery visible.
      try {
        var latest = billingJob_(job.requestId).squareBilling;
        if (latest && latest.intent) {
          latest.lastError = /^Square billing /.test(error.message) ? error.message : "Square billing response is invalid.";
          latest.lastAttemptAt = nowIso_();
          saveBilling_(job, latest);
        }
      } catch (ignored) { /* Caller still receives uncertain/failure status. */ }
      throw error;
    }
  } finally { lock.releaseLock(); }
}

function recoverBillingOrder_(job, state, config, amounts) {
  // An expired intent without both durable IDs has an unknown creation result.
  // Never recreate a customer/order or reset the original retry keys here.
  if (!squareId_(state.customerId) || !squareId_(state.orderId)) throw new Error("Square billing creation needs manual recovery.");
  var order = squareRead_(config, "orders/" + encodeURIComponent(state.orderId)).order;
  validateBillingOrder_(order, job, config, amounts);
  if (order.customer_id !== state.customerId) throw new Error("Square billing identity or amounts do not match.");
  var cursor = "", seen = [], matches = [], pageCount = 0;
  do {
    if (pageCount >= 5 || seen.indexOf(cursor) !== -1) throw new Error("Square billing creation needs manual recovery.");
    seen.push(cursor); pageCount += 1;
    // Scan the whole location, not just the recipient: Square permits the
    // invoice recipient to differ from the order customer.
    var data = squareRead_(config, "invoices?location_id=" + encodeURIComponent(config.locationId) + "&limit=200" + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""));
    var invoices = data.invoices === undefined ? [] : data.invoices;
    if (!Array.isArray(invoices) || invoices.some(function(invoice) { return !invoice || !squareId_(invoice.id) || !squareId_(invoice.order_id) || invoice.location_id !== config.locationId; })) throw new Error("Square billing response is invalid.");
    invoices.forEach(function(invoice) { if (invoice.order_id === state.orderId && matches.indexOf(invoice.id) === -1) matches.push(invoice.id); });
    if (matches.length > 1 || (data.cursor !== undefined && (typeof data.cursor !== "string" || data.cursor.length > 2048))) throw new Error("Square billing creation needs manual recovery.");
    cursor = data.cursor || "";
  } while (cursor);
  if (matches.length) {
    var invoice = squareRead_(config, "invoices/" + encodeURIComponent(matches[0])).invoice;
    state.invoiceId = matches[0];
    validateBillingInvoice_(invoice, state, config, amounts);
  } else if (order.state !== "OPEN" || !Array.isArray(order.tenders || []) || (order.tenders || []).length) {
    throw new Error("Square billing creation needs manual recovery.");
  }
  state.orderRecovery = { checkedAt: nowIso_(), pagesChecked: pageCount, existingInvoiceFound: Boolean(matches.length) };
  saveBilling_(job, state); // Absence/recovered association must survive readback.
  // Any later CreateInvoice still uses this same order. Square permits only
  // one invoice per order, including if a concurrent provider action wins.
}

function billingInvoicePayload_(job, state, config, amounts) {
  var requests = [];
  if (amounts.deposit > 0 && amounts.deposit < amounts.quote) requests.push({ request_type: "DEPOSIT", due_date: state.intent.depositDueDate, fixed_amount_requested_money: { amount: amounts.deposit, currency: "CAD" }, automatic_payment_source: "NONE", tipping_enabled: false });
  requests.push({ request_type: "BALANCE", due_date: state.intent.balanceDueDate, automatic_payment_source: "NONE", tipping_enabled: false });
  return { idempotency_key: state.intent.key + (state.intent.invoiceDateRevision ? "-i-date1" : "-i"), invoice: { location_id: config.locationId, order_id: state.orderId, primary_recipient: { customer_id: state.customerId },
    payment_requests: requests, accepted_payment_methods: { card: true }, delivery_method: "SHARE_MANUALLY", title: "Booking " + job.requestId } };
}

function createBillingInvoice_(job, state, config, amounts) {
  try { return squareRead_(config, "invoices", billingInvoicePayload_(job, state, config, amounts)).invoice; }
  catch (error) {
    // Never change a request after a lost response, timeout, unrelated 400, or
    // unknown result. Only this explicit provider validation rejection permits
    // a one-time date revision, using the same customer/order and fixed amounts.
    if (error.squareDueDateRejected !== true || state.invoiceId || state.intent.invoiceDateRevision) throw error;
    var dates = billingDueDates_(job, config);
    var deposit = state.intent.depositDueDate > dates.depositDueDate ? state.intent.depositDueDate : dates.depositDueDate;
    var balance = [state.intent.balanceDueDate, dates.balanceDueDate, deposit].sort().pop();
    if (deposit === state.intent.depositDueDate && balance === state.intent.balanceDueDate) throw error;
    state.invoiceDateCorrection = { reason: "SQUARE_REJECTED_DUE_DATE", previousDepositDueDate: state.intent.depositDueDate, previousBalanceDueDate: state.intent.balanceDueDate, correctedAt: nowIso_() };
    state.intent.depositDueDate = deposit; state.intent.balanceDueDate = balance;
    state.intent.locationTimezone = dates.locationTimezone; state.intent.invoiceDateRevision = 1;
    saveBilling_(job, state); // Verify the revised payload/key before retrying.
    return squareRead_(config, "invoices", billingInvoicePayload_(job, state, config, amounts)).invoice;
  }
}

function squareMoney_(money) {
  var amount = DashboardContracts.squareCad(money);
  if (amount === null) throw new Error("Square billing response is invalid.");
  return amount;
}

function validateBillingOrder_(order, job, config, amounts, expectedOrderId) {
  if (!order || !squareId_(order.id) || (expectedOrderId && order.id !== expectedOrderId) || order.reference_id !== job.requestId || order.location_id !== config.locationId || squareMoney_(order.total_money) !== amounts.quote) throw new Error("Square billing identity or amounts do not match.");
}

function validateBillingInvoice_(invoice, state, config, amounts) {
  if (!invoice || invoice.id !== state.invoiceId || invoice.order_id !== state.orderId || invoice.location_id !== config.locationId || !squareId_(invoice.primary_recipient && invoice.primary_recipient.customer_id) || invoice.primary_recipient.customer_id !== state.customerId || !Number.isSafeInteger(invoice.version) || invoice.version < 0 || !Array.isArray(invoice.payment_requests)) throw new Error("Square billing identity or amounts do not match.");
  var requests = invoice.payment_requests;
  var split = amounts.deposit > 0 && amounts.deposit < amounts.quote;
  if (requests.length !== (split ? 2 : 1)) throw new Error("Square billing identity or amounts do not match.");
  var deposit = 0, balance = 0, types = {};
  requests.forEach(function(r) {
    if (types[r.request_type] || ["DEPOSIT", "BALANCE"].indexOf(r.request_type) === -1 || !DashboardContracts.dateOnly(r.due_date)) throw new Error("Square billing identity or amounts do not match.");
    if (r.due_date !== (r.request_type === "DEPOSIT" ? state.intent.depositDueDate : state.intent.balanceDueDate)) throw new Error("Square billing identity or amounts do not match.");
    types[r.request_type] = true;
    if (r.request_type === "DEPOSIT") deposit = squareMoney_(r.computed_amount_money);
    else balance = squareMoney_(r.computed_amount_money);
    if (squareMoney_(r.total_completed_amount_money) > squareMoney_(r.computed_amount_money)) throw new Error("Square billing response is invalid.");
  });
  if (!types.BALANCE || deposit !== (split ? amounts.deposit : 0) || balance !== (split ? amounts.balance : amounts.quote)) throw new Error("Square billing identity or amounts do not match.");
  if (["DRAFT", "UNPAID", "SCHEDULED", "PARTIALLY_PAID", "PAID", "CANCELED", "FAILED", "PAYMENT_PENDING", "REFUNDED", "PARTIALLY_REFUNDED"].indexOf(invoice.status) === -1) throw new Error("Square billing response is invalid.");
}

function reconcileBilling_(job, state, config, amounts, extraPaymentId, eventId) {
  var invoice = squareRead_(config, "invoices/" + encodeURIComponent(state.invoiceId)).invoice;
  validateBillingInvoice_(invoice, state, config, amounts);
  if (Number.isSafeInteger(state.invoiceVersion) && invoice.version < state.invoiceVersion) throw new Error("Square billing response is invalid.");
  var order = squareRead_(config, "orders/" + encodeURIComponent(state.orderId)).order;
  // Square replaces a partially paid order with one custom-amount line on
  // cancellation. Only honor that shape for an already associated invoice.
  var orderTotal = order && squareMoney_(order.total_money);
  var lineItems = order && order.line_items;
  var rewrittenOrder = invoice.status === "CANCELED" && job.squareBilling && job.squareBilling.invoiceId === invoice.id &&
    order && order.state === "COMPLETED" && orderTotal > 0 && orderTotal < amounts.quote &&
    Array.isArray(lineItems) && lineItems.length === 1 && lineItems[0] &&
    lineItems[0].item_type === "CUSTOM_AMOUNT" && lineItems[0].quantity === "1" && squareMoney_(lineItems[0].total_money) === orderTotal;
  validateBillingOrder_(order, job, config, rewrittenOrder ? { quote: orderTotal } : amounts, state.orderId);
  var ids = (state.paymentIds || []).slice();
  var tenders = order.tenders || [];
  if (!Array.isArray(tenders)) throw new Error("Square billing response is invalid.");
  tenders.forEach(function(t) { var id = t.payment_id || t.id; if (!squareId_(id)) throw new Error("Square billing response is invalid."); ids.push(id); });
  if (extraPaymentId) ids.push(extraPaymentId);
  ids = ids.filter(function(id, index) { return ids.indexOf(id) === index; });
  if (ids.length > 100) throw new Error("Square billing has too many payments for automatic reconciliation.");
  var paid = 0, refunded = 0, refundReview = false, pending = false, failed = false, canceled = false, unsupported = false;
  var refundIds = state.refundIds || [];
  if (!Array.isArray(refundIds) || refundIds.length > 100) throw new Error("Square billing response is invalid.");
  refundIds.forEach(function(id) {
    var r = squareRead_(config, "refunds/" + encodeURIComponent(id)).refund;
    if (!r || r.id !== id || ids.indexOf(r.payment_id) === -1 || ["PENDING", "COMPLETED", "FAILED", "REJECTED"].indexOf(r.status) === -1) throw new Error("Square billing response is invalid.");
    if (r.status === "PENDING" || r.status === "COMPLETED") refundReview = true;
  });
  var payments = ids.map(function(id) {
    var p = squareRead_(config, "payments/" + encodeURIComponent(id)).payment;
    if (!p || p.id !== id || p.order_id !== state.orderId || p.location_id !== config.locationId || (p.reference_id && p.reference_id !== job.requestId) || typeof p.source_type !== "string" || !/^[A-Z_]{1,40}$/.test(p.source_type) || ["APPROVED", "PENDING", "COMPLETED", "CANCELED", "FAILED"].indexOf(p.status) === -1 || typeof p.updated_at !== "string" || p.updated_at.length > 64 || !DashboardContracts.instant(p.updated_at)) throw new Error("Square billing identity or amounts do not match.");
    var amount = squareMoney_(p.amount_money), refund = p.refunded_money === undefined ? 0 : squareMoney_(p.refunded_money);
    var priorPayment = (state.payments || []).filter(function(previous) { return previous.paymentId === id; })[0];
    if (priorPayment) {
      var observedAt = Date.parse(p.updated_at), priorAt = Date.parse(priorPayment.updatedAt);
      if (!Number.isFinite(priorAt) || observedAt < priorAt || refund < priorPayment.refundedCents ||
          (observedAt === priorAt && (p.status !== priorPayment.status || p.source_type !== priorPayment.sourceType ||
            amount !== priorPayment.amountCents || refund !== priorPayment.refundedCents))) {
        throw new Error("Square billing response is invalid.");
      }
    }
    if (refund > amount || (p.refund_ids !== undefined && (!Array.isArray(p.refund_ids) || p.refund_ids.some(function(id) { return !squareId_(id); })))) throw new Error("Square billing response is invalid.");
    if (refund || (p.refund_ids || []).length) refundReview = true;
    refunded += refund;
    if (p.source_type !== "CARD") unsupported = true;
    else if (p.status === "COMPLETED") paid += amount - refund;
    pending = pending || p.status === "APPROVED" || p.status === "PENDING";
    failed = failed || p.status === "FAILED";
    canceled = canceled || p.status === "CANCELED";
    return { paymentId: id, status: p.status, sourceType: p.source_type || "UNKNOWN", amountCents: amount, refundedCents: refund, updatedAt: p.updated_at };
  });
  var invoicePaid = 0, depositPaid = 0;
  invoice.payment_requests.forEach(function(r) {
    var amount = squareMoney_(r.total_completed_amount_money); invoicePaid += amount;
    if (r.request_type === "DEPOSIT") depositPaid = amount;
  });
  if (rewrittenOrder) {
    var grossCompleted = payments.reduce(function(total, payment) {
      return total + (payment.status === "COMPLETED" ? payment.amountCents : 0);
    }, 0);
    if (grossCompleted !== orderTotal) throw new Error("Square billing identity or amounts do not match.");
  }
  if (amounts.deposit === amounts.quote) depositPaid = invoicePaid;
  var mismatch = paid > amounts.quote || paid !== invoicePaid || unsupported;
  var terminal = invoice.status === "CANCELED" || invoice.status === "FAILED";
  var review = refundReview || invoice.status === "REFUNDED" || invoice.status === "PARTIALLY_REFUNDED";
  function outcome(required, covered) {
    if (review) return "REFUND_REVIEW";
    if (terminal) return invoice.status;
    if (mismatch) return "RECONCILIATION_REQUIRED";
    if (required === 0) return "NOT_REQUIRED";
    if (covered >= required) return "VERIFIED";
    if (pending || invoice.status === "PAYMENT_PENDING") return "PENDING";
    if (covered > 0) return "PARTIAL";
    if (failed) return "FAILED";
    if (canceled) return "CANCELED";
    return "UNPAID";
  }
  state.paymentIds = ids; state.payments = payments;
  state.status = invoice.status; state.invoiceVersion = invoice.version;
  state.cardPaidCents = paid; state.refundedCents = refunded; state.invoicePaidCents = invoicePaid;
  state.depositOutcome = outcome(amounts.deposit, Math.min(depositPaid, paid));
  state.balanceOutcome = outcome(amounts.balance, Math.max(Math.min(invoicePaid, paid) - amounts.deposit, 0));
  if (state.balanceOutcome === "VERIFIED" && invoice.status !== "PAID") state.balanceOutcome = "RECONCILIATION_REQUIRED";
  state.outstandingCents = Math.max(amounts.quote - paid, 0);
  state.checkedAt = nowIso_(); state.lastAttemptAt = state.checkedAt; state.lastError = "";
  state.publicUrl = typeof invoice.public_url === "string" && /^https:\/\/(?:squareup\.com|squareupsandbox\.com)\/pay-invoice\/[^\s]+$/.test(invoice.public_url) ? invoice.public_url : "";
  if (eventId) { state.eventIds = (state.eventIds || []).filter(function(id) { return id !== eventId; }).concat([eventId]).slice(-100); }
  return saveBilling_(job, state);
}

function handleSquareWebhook_(payload) {
  var expected = PropertiesService.getScriptProperties().getProperty("SQUARE_WEBHOOK_TOKEN");
  if (!expected || expected.length < 32 || expected === getConfig_().apiToken || typeof payload.token !== "string" || !constantTimeEquals_(payload.token, expected)) throw new Error("Unauthorized.");
  var allowed = ["action", "token", "eventId", "resourceType", "resourceId"];
  if (Object.keys(payload).some(function(key) { return allowed.indexOf(key) === -1; }) || !squareId_(payload.eventId) || !squareId_(payload.resourceId) || ["invoice", "payment", "refund"].indexOf(payload.resourceType) === -1) throw new Error("Invalid Square webhook.");
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var config = squareConfig_(), invoiceId = "", orderId = "", paymentId = "", refundId = "";
    if (payload.resourceType === "invoice") invoiceId = payload.resourceId;
    else {
      paymentId = payload.resourceId;
      if (payload.resourceType === "refund") {
        var refund = squareRead_(config, "refunds/" + encodeURIComponent(payload.resourceId)).refund;
        if (!refund || refund.id !== payload.resourceId) throw new Error("Square billing response is invalid.");
        if (refund.unlinked === true && (refund.payment_id == null || refund.payment_id === "")) return { ok: true, processed: false, ignored: "unlinkedRefund" };
        if (refund.unlinked === true || !squareId_(refund.payment_id)) throw new Error("Square billing response is invalid.");
        paymentId = refund.payment_id;
        refundId = refund.id;
      }
      var payment = squareRead_(config, "payments/" + encodeURIComponent(paymentId)).payment;
      if (!payment || payment.id !== paymentId || payment.location_id !== config.locationId) return { ok: true, processed: false };
      orderId = payment.order_id;
      if (!squareId_(orderId)) return { ok: true, processed: false };
    }
    var rows = readSheetRows_(getDashboardSpreadsheet_(), CONFIG.jobsSheetName).filter(function(row) {
      var state = row.squareBilling || {};
      return state.invoiceId && (invoiceId ? state.invoiceId === invoiceId : state.orderId === orderId);
    });
    if (!rows.length) return { ok: true, processed: false };
    if (rows.length !== 1) throw new Error("Square billing requires one intake and Jobs identity.");
    var job = billingJob_(rows[0].requestId), amounts = billingAmounts_(job, true), state = billingState_(job, config, amounts);
    if ((state.eventIds || []).indexOf(payload.eventId) !== -1) return { ok: true, processed: true, duplicate: true };
    if (refundId) {
      state.refundIds = (state.refundIds || []).concat([refundId]).filter(function(id, index, ids) { return ids.indexOf(id) === index; });
    }
    reconcileBilling_(job, state, config, amounts, paymentId, payload.eventId);
    return { ok: true, processed: true };
  } finally { lock.releaseLock(); }
}
