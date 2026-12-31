import { BRAND } from "../lib/brand";
import { useEffect, useRef, useState } from "react";
import { AnimatedNumber } from "./AnimatedNumber";
import { BrandMark } from "./BrandMark";
import { Icon } from "./icons";
import { formatCurrency } from "../lib/formatters";
import { useTheme } from "../lib/useTheme";

export function AppHeader({ dock, title, owed, onOpenFinances, status, hasError, isBusy, monthName, monthRevenue, monthCompleted, onRefresh, isRefreshDisabled, onSignOut, shortcutsOn, onToggleShortcuts, onOpenPalette, onOpenHelp, demo, identity }) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const [theme, toggleTheme] = useTheme();
  const themeLabel = theme === "dark" ? "Switch to light look" : "Switch to dark look";

  useEffect(() => {
    if (!isMenuOpen) return undefined;
    function close(event) {
      if (event.type === "keydown" ? event.key === "Escape" : !menuRef.current.contains(event.target)) {
        setIsMenuOpen(false);
        if (event.type === "keydown") menuRef.current.querySelector("button").focus();
      }
    }
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [isMenuOpen]);

  return (
    <header className="app-header ink">
      <div className="app-header__brand">
        <BrandMark className={`app-header__mark${isBusy ? " is-driving" : ""}`} />
        <div>
          <h1>{title || BRAND.productName}</h1>
          <p className="app-header__company">{BRAND.companyName}</p>
        </div>
      </div>

      {dock}

      <div className="app-header__side">
        <div className="figures">
          {monthRevenue != null ? <p className="month" title="Quoted totals of jobs completed this month. This is not a record of collected payment.">
            <span className="figure"><span>Done in {monthName}</span> <strong><AnimatedNumber value={monthRevenue} format={formatCurrency} /></strong></span>
            <span className="figure"><span>Jobs done</span> <strong><AnimatedNumber value={monthCompleted} /></strong></span>
          </p> : null}
          {onOpenFinances && owed > 0 ? <button type="button" className="figure owed-chip" onClick={onOpenFinances} data-tip="Open Finances"><span>Owed</span> <strong>{formatCurrency(owed)}</strong></button> : null}
        </div>
        <div className="app-header__tools">
          <p className={`sync${hasError ? " sync--error" : isBusy ? " sync--busy" : ""}`} role="status">
            <Icon name={hasError ? "warning" : "connected"} />
            <span className="visually-hidden">Dashboard status: </span>
            <span className="sync__text">{status}</span>
          </p>
          {demo}
          {onOpenPalette ? <button type="button" className="icon-button" onClick={onOpenPalette} aria-label="Jump to a booking or action" aria-haspopup="dialog" data-tip="Jump (Ctrl or Cmd + K)"><Icon name="search" /></button> : null}
          <button type="button" className="icon-button" onClick={onRefresh} disabled={isRefreshDisabled} aria-label="Refresh jobs" data-tip="Refresh jobs" data-key={shortcutsOn ? "R" : undefined}>
            <Icon name="refresh" />
          </button>
          <button type="button" className="icon-button" onClick={toggleTheme} aria-label={themeLabel} data-tip={themeLabel}>
            <Icon name={theme === "dark" ? "day" : "moon"} />
          </button>
          <div className="profile" ref={menuRef}>
            <button type="button" className="icon-button" onClick={() => setIsMenuOpen((open) => !open)} aria-expanded={isMenuOpen} aria-label="Account menu">
              <Icon name="profile" />
            </button>
            <div className="profile__menu" hidden={!isMenuOpen}>
              {identity ? <p className="profile__who">{identity.name} · {identity.role === "admin" ? "Administrator" : "Operator"}</p> : null}
              {onOpenHelp ? <button type="button" onClick={() => { setIsMenuOpen(false); menuRef.current.querySelector("button").focus(); onOpenHelp(); }}><span className="help-mark" aria-hidden="true">?</span>How this works</button> : null}
              <button type="button" onClick={onToggleShortcuts} aria-pressed={shortcutsOn}>Keyboard shortcuts: {shortcutsOn ? "on" : "off"}</button>
              {onSignOut ? <button type="button" onClick={onSignOut}>Sign out</button> : null}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
