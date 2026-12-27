// Closed without the work happening. Kept for the record; no money or calendar time counts.
export const isCalledOff = (status) => status === "LOST" || status === "CANCELLED";
// Nothing left to schedule: done, lost or cancelled. A done booking may still owe a balance.
export const isFinished = (status) => status === "DONE" || isCalledOff(status);
