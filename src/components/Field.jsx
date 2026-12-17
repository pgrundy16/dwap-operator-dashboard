// A labelled fact: small muted label over a value. Used for every read-only detail in the booking panels.
export function Field({ label, value, className = "" }) {
  return (
    <div className={`detail-field ${className}`.trim()}>
      <span>{label}</span>
      <strong>{value || "Not set"}</strong>
    </div>
  );
}
