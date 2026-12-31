const PATHS = {
  week: <><path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h2M12 14h2M16 14h.1M8 17h2M12 17h2" /></>,
  route: <><circle cx="6" cy="6" r="2" /><rect x="16" y="16" width="4" height="4" /><path d="M8 6h6a3 3 0 0 1 0 6h-4a3 3 0 0 0 0 6h5" /></>,
  lock: <><rect x="5" y="11" width="14" height="9" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  chevronDown: <path d="m6 10 6 6 6-6" />,
  chevronLeft: <path d="m14 6-6 6 6 6" />,
  chevronRight: <path d="m10 6 6 6-6 6" />,
  play: <path d="M8 5.5v13l10.5-6.5z" />,
  pause: <path d="M8.5 6v12M15.5 6v12" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  day: <><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" /></>,
  moon: <path d="M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7z" />,
  dispatch: <><circle cx="6" cy="18" r="2" /><circle cx="18" cy="6" r="2" /><path d="M8 18h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7" /></>,
  operations: <><path d="M3 7h10v9H3zM13 10h4l3 3v3h-7" /><circle cx="7" cy="17.5" r="1.6" /><circle cx="16.5" cy="17.5" r="1.6" /></>,
  pipeline: <path d="M4 5h4v14H4zM10 5h4v9h-4zM16 5h4v11h-4z" />,
  finances: <><path d="M4 20V4M4 20h16" /><path d="M8 16v-4M12 16V8M16 16v-6" /></>,
  connected: <><circle cx="12" cy="12" r="8.5" /><path d="m8.5 12 2.4 2.4 4.6-4.8" /></>,
  warning: <><path d="M12 4 21 19H3z" /><path d="M12 10v4M12 16.5v.1" /></>,
  refresh: <path d="M19 8a8 8 0 0 0-14 1M5 4v5h5M5 16a8 8 0 0 0 14-1M19 20v-5h-5" />,
  profile: <><circle cx="12" cy="9" r="3.5" /><path d="M5 20c1.2-3.6 4-5 7-5s5.800 1.4 7 5" /></>,
  focus: <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
  unfocus: <path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  edit: <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  minus: <path d="M6 12h12" />,
  alert: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5v5.5M12 16.3v.1" /></>,
  arrowLeft: <path d="M19 12H5M11 6l-6 6 6 6" />,
  search: <><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5 5" /></>,
};

export function Icon({ name, size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" aria-hidden="true" focusable="false">
      {PATHS[name]}
    </svg>
  );
}
