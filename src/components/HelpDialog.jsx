import { useEffect, useRef } from "react";
import { Icon } from "./icons";

const KEYS = [
  ["Move around", [[["G", "then", "O"], "Operations"], [["G", "then", "W"], "Week"], [["G", "then", "D"], "Dispatch"], [["G", "then", "P"], "Pipeline"], [["G", "then", "F"], "Finances"], [["Ctrl or Cmd", "+", "K"], "Jump to anything"]]],
  ["In Operations", [[["J"], "Next booking"], [["K"], "Previous booking"], [["1", "to", "6"], "Open a booking tab"], [["/"], "Search bookings"], [["F"], "Focus mode"]]],
  ["Anywhere", [[["R"], "Refresh jobs"], [["?"], "This help"], [["Esc"], "Close or go back"]]],
];
const JOINERS = ["then", "+", "to"];

// How the work flows and which keys get around it. Opened by the ? key, the account menu or the queue. Reading only.
export function HelpDialog({ open, onClose, shortcutsOn }) {
  const ref = useRef(null);
  const opener = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) { opener.current = document.activeElement; dialog.showModal(); }
    else if (!open && dialog.open) { dialog.close(); opener.current?.focus?.(); }
  }, [open]);
  return (
    <dialog ref={ref} className="help" aria-labelledby="help-title" onClose={onClose} onClick={(event) => { if (event.target === ref.current) onClose(); }}>
      <div className="help__head">
        <h2 id="help-title">How this works</h2>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Close help"><Icon name="close" /></button>
      </div>
      <ol className="help__steps">
        <li data-stage="NEW"><strong>Record the quote.</strong> Prepare the quote and deposit outside the dashboard, then record them here.</li>
        <li data-stage="DEPOSIT_SENT"><strong>Send it yourself.</strong> Approve the message here, send it from email or Quo, then record the result.</li>
        <li data-stage="CONFIRMED"><strong>Confirm the booking.</strong> Check acceptance, payment and schedule first. Confirming creates the Jobs calendar event.</li>
        <li data-stage="DONE"><strong>Mark it done.</strong> Enter the hours worked, then record the balance once it is paid.</li>
        <li data-stage="LOST"><strong>Mark a lead lost.</strong> If a request will not go ahead before it is confirmed, choose a reason at the end of its Overview. Its lead calendar event is removed.</li>
        <li data-stage="CANCELLED"><strong>Cancel a booking.</strong> A confirmed booking is cancelled from the same place, which frees its Jobs calendar time. Refunds and customer messages are still yours to do.</li>
      </ol>
      <div className="help__keys" data-off={shortcutsOn ? undefined : true}>
        <h3>Keyboard shortcuts</h3>
        <p>{shortcutsOn ? "Keys only move you around. None of them changes a booking." : "Single-key shortcuts are off. Turn them on from the account menu."}</p>
        <div className="help__groups">
          {KEYS.map(([group, rows]) => (
            <section key={group}>
              <h4>{group}</h4>
              <dl>{rows.map(([keys, label]) => <div key={label}><dt>{keys.map((key) => JOINERS.includes(key) ? <span key={key}>{key}</span> : <kbd key={key}>{key}</kbd>)}</dt><dd>{label}</dd></div>)}</dl>
            </section>
          ))}
        </div>
      </div>
    </dialog>
  );
}
