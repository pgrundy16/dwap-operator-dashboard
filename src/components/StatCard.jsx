export function StatCard({ label, value, helper, accent, pressed, onToggle }) {
  const body = (
    <>
      <span className="stat-card__label">{label}</span>
      <strong className="stat-card__value" key={String(value)}>{value}</strong>
      <span className="stat-card__helper">{helper}</span>
    </>
  );
  return (
    <article className={`stat-card${accent ? ` stat-card--${accent}` : ""}`}>
      {onToggle ? (
        <button type="button" className="stat-card__button" aria-pressed={Boolean(pressed)} onClick={onToggle}>{body}</button>
      ) : body}
    </article>
  );
}
