// Default truck mark, shared with the Time Ticket app icon. Body follows currentColor, cab follows --mark-accent.
export function BrandMark({ className }) {
  return (
    <svg className={className} viewBox="56 130 432 320" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <g stroke="currentColor">
        <rect x="80" y="155" width="250" height="190" rx="12" strokeWidth="32" />
        <path d="M80 223h250" strokeWidth="32" />
        <circle className="mark-wheel" cx="180" cy="382" r="40" strokeWidth="28" />
      </g>
      <g stroke="var(--mark-accent, currentColor)">
        <path d="M330 210h72l48 62v73H330" strokeWidth="32" />
        <circle className="mark-wheel" cx="382" cy="382" r="40" strokeWidth="28" />
      </g>
    </svg>
  );
}
