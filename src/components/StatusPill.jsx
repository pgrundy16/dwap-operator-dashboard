const statusLabels = {
  NEW: "New",
  DEPOSIT_SENT: "Quote recorded",
  CONFIRMED: "Confirmed",
  DONE: "Done",
  LOST: "Lost",
  CANCELLED: "Cancelled",
};

export function StatusPill({ status }) {
  return (
    <span className={`status-pill status-pill--${status.toLowerCase()}`}>
      {statusLabels[status] || status}
    </span>
  );
}
