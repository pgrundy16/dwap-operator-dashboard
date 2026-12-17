import { useEffect, useMemo, useRef, useState } from "react";
import { JOB_TABS } from "./JobDetail";
import { StatusPill } from "./StatusPill";

// Ctrl/Cmd+K: jump to a booking or a tab by typing. Navigation only; nothing here writes a record.
export function CommandPalette({ open, jobs, commands = [], onClose, onSelectJob, onTab }) {
  const dialogRef = useRef(null);
  const inputRef = useRef(null);
  const opener = useRef(null);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const tabs = JOB_TABS.map(([id, label]) => ({ kind: "tab", id, label: `Open ${label} tab`, hay: `${label} tab` }));
    const matches = [...jobs].sort((a, b) => Number(["LOST", "CANCELLED", "DONE"].includes(a.status)) - Number(["LOST", "CANCELLED", "DONE"].includes(b.status))).map((job) => ({ kind: "job", id: job.requestId, job, hay: `${job.customerName} ${job.requestId} ${job.serviceType}`.toLowerCase() }));
    const actions = commands.map((command) => ({ kind: "command", id: command.id, label: command.label, hint: command.hint, run: command.run, hay: command.label.toLowerCase() }));
    const pool = needle ? [...matches, ...tabs, ...actions] : [...matches.slice(0, 5), ...tabs, ...actions];
    return (needle ? pool.filter((item) => item.hay.toLowerCase().includes(needle)) : pool).slice(0, 10);
  }, [jobs, commands, query]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      opener.current = document.activeElement;
      setQuery("");
      setCursor(0);
      dialog.showModal();
      inputRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
      opener.current?.focus?.();
    }
  }, [open]);

  useEffect(() => setCursor(0), [query]);

  useEffect(() => {
    if (open) document.getElementById(`palette-${cursor}`)?.scrollIntoView({ block: "nearest" });
  }, [open, cursor]);

  function choose(item) {
    if (!item) return;
    if (item.kind === "job") onSelectJob(item.id);
    else if (item.kind === "command") { onClose(); item.run(); return; }
    else onTab(item.id);
    onClose();
  }

  function onKeyDown(event) {
    if (event.key === "ArrowDown") setCursor((value) => Math.max(0, Math.min(value + 1, results.length - 1)));
    else if (event.key === "ArrowUp") setCursor((value) => Math.max(value - 1, 0));
    else if (event.key === "Enter") choose(results[cursor]);
    else return;
    event.preventDefault();
  }

  return (
    <dialog ref={dialogRef} className="palette" aria-label="Jump to a booking, tab or action" onClose={onClose} onCancel={onClose}
      onClick={(event) => { if (event.target === dialogRef.current) onClose(); }}>
      <input ref={inputRef} className="palette__input" role="combobox" aria-expanded="true" aria-controls="palette-list"
        aria-activedescendant={results[cursor] ? `palette-${cursor}` : undefined} aria-label="Search bookings, tabs and actions"
        placeholder="Search bookings, tabs or actions" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={onKeyDown} autoComplete="off" />
      <ul id="palette-list" className="palette__list" role="listbox" aria-label="Results">
        {results.map((item, index) => (
          <li key={`${item.kind}-${item.id}`} id={`palette-${index}`} role="option" aria-selected={index === cursor}
            className="palette__item" onMouseMove={() => setCursor(index)} onClick={() => choose(item)}>
            {item.kind === "job"
              ? <><span className="palette__name">{item.job.customerName}</span><span className="palette__meta">{item.job.serviceType}</span><StatusPill status={item.job.status} /></>
              : <><span className="palette__name">{item.label}</span>{item.hint ? <kbd>{item.hint}</kbd> : null}</>}
          </li>
        ))}
        {results.length === 0 ? <li className="palette__empty" role="presentation">Nothing matches “{query}”.</li> : null}
      </ul>
      <p className="palette__hint"><kbd>↑</kbd> <kbd>↓</kbd> to move, <kbd>Enter</kbd> to open, <kbd>Esc</kbd> to close</p>
    </dialog>
  );
}
