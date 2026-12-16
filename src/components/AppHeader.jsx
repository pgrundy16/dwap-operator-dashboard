import { useEffect, useRef, useState } from "react";
import { AnimatedNumber } from "./AnimatedNumber";
import { BrandMark } from "./BrandMark";
import { Icon } from "./icons";
import { formatCurrency } from "../lib/formatters";

const DOCK = [["day", "Day"], ["dispatch", "Dispatch"], ["operations", "Operations"], ["pipeline", "Pipeline"], ["finances", "Finances"]];

function Dock() {
  return (
    <nav className="dock" aria-label="Workspaces">
      {DOCK.map(([icon, name]) => {
        const current = name === "Operations";
        return (
          <button type="button" key={name} className="dock__item" aria-current={current ? "page" : undefined} aria-disabled={current ? undefined : true} data-tip={current ? undefined : `${name} · coming soon`}>
            <Icon name={icon} size={20} />
            <span className="dock__label">{name}</span>
            {current ? null : <span className="dock__soon">Soon</span>}
          </button>
        );
      })}
    </nav>
  );
}

export function AppHeader({ status, hasError, isBusy, monthName, monthRevenue, monthCompleted, onRefresh, isRefreshDisabled, onSignOut, shortcutsOn, onToggleShortcuts }) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef(null);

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
    <header className="app-header">
      <div className="app-header__brand">
        <BrandMark className="app-header__mark" />
        <div>
          <p className="eyebrow">Operator dashboard</p>
          <h1>Operations</h1>
        </div>
      </div>

      <Dock />

      <div className="app-header__side">
        <div className="app-header__tools">
          <p className={`sync${hasError ? " sync--error" : isBusy ? " sync--busy" : ""}`} role="status">
            <Icon name={hasError ? "warning" : "connected"} />
            <span className="visually-hidden">Dashboard status: </span>
            <span className="sync__text">{status}</span>
          </p>
          <button type="button" className="icon-button" onClick={onRefresh} disabled={isRefreshDisabled} aria-label="Refresh jobs" data-tip="Refresh jobs" data-key={shortcutsOn ? "R" : undefined}>
            <Icon name="refresh" />
          </button>
          <div className="profile" ref={menuRef}>
            <button type="button" className="icon-button" onClick={() => setIsMenuOpen((open) => !open)} aria-expanded={isMenuOpen} aria-label="Account menu">
              <Icon name="profile" />
            </button>
            <div className="profile__menu" hidden={!isMenuOpen}>
              <button type="button" onClick={onToggleShortcuts} aria-pressed={shortcutsOn}>Keyboard shortcuts: {shortcutsOn ? "on" : "off"}</button>
              {onSignOut ? <button type="button" onClick={onSignOut}>Sign out</button> : null}
            </div>
          </div>
        </div>
        <p className="month" title="Quoted totals of jobs completed this month. This is not a record of collected payment.">
          <span>{monthName} revenue</span> <strong><AnimatedNumber value={monthRevenue} format={formatCurrency} /></strong>
          <span>Completed</span> <strong><AnimatedNumber value={monthCompleted} /></strong>
        </p>
      </div>
    </header>
  );
}
