function assertAuthorized_(request) {
  var configuredToken = getConfig_().apiToken;
  if (!configuredToken || configuredToken.length < 32) {
    throw new Error("Dashboard API token is not configured.");
  }

  var candidate = request && request.token;

  if (typeof candidate !== "string" || !constantTimeEquals_(candidate, String(configuredToken))) {
    throw new Error("Unauthorized.");
  }
}

function constantTimeEquals_(left, right) {
  left = String(left || "");
  right = String(right || "");
  var difference = left.length ^ right.length;
  var maxLength = Math.max(left.length, right.length);
  for (var i = 0; i < maxLength; i += 1) {
    difference |= (left.charCodeAt(i) || 0) ^ (right.charCodeAt(i) || 0);
  }
  return difference === 0;
}
