// The editable fields of a booking, and how a refreshed copy of the booking is folded into what the operator is typing.
export function buildQuoteDraft(job) {
  const quoteTotal = job?.quoteTotal ?? "";
  const depositAmount = job?.depositAmount ?? "";
  return {
    quoteTotal,
    depositAmount,
    balanceDue: quoteTotal === "" ? "" : Math.max(Number(quoteTotal) - Number(depositAmount || 0), 0),
    depositLink: job?.depositLink ?? "",
    preferredDate: job?.preferredDate ?? "",
    preferredTime: job?.preferredTime ?? "",
    estimatedTimeHours: job?.estimatedTimeHours ?? "",
    operatorNotes: job?.operatorNotes ?? "",
    actualDurationHours: job?.actualDurationHours ?? "",
    balanceCollected: job?.balanceCollected === true,
  };
}

const sameValue = (a, b) => {
  if (String(a) === String(b)) return true;
  // "800.0" typed, 800 saved: the same amount.
  return a !== "" && b !== "" && typeof a !== "boolean" && Number.isFinite(Number(a)) && Number.isFinite(Number(b)) && Number(a) === Number(b);
};

// A refresh of the same booking (after a save, a failed save, or a reload) must never throw away what the operator
// typed. Fields they have not touched follow the saved copy; fields they have changed keep their text. Once a save
// succeeds the saved copy equals the typed text, so the draft is clean again.
export function mergeDraft(previousSaved, nextSaved, current) {
  const merged = { ...nextSaved };
  for (const key of Object.keys(nextSaved)) {
    if (key === "balanceDue") continue;
    const untouched = sameValue(current[key], previousSaved[key]);
    const landed = sameValue(current[key], nextSaved[key]);
    if (!untouched && !landed) merged[key] = current[key];
  }
  merged.balanceDue = merged.quoteTotal === "" ? "" : Math.max(Number(merged.quoteTotal) - Number(merged.depositAmount || 0), 0);
  return merged;
}
