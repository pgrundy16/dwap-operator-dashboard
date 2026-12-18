import { useEffect, useId, useRef, useState } from "react";
import { DEMO_NOTES } from "../lib/demoNotes";

// One chip in the header replaces every demo banner and "coming soon" block. It opens a short panel for the current page.
export function DemoChip({ view, isDemo, onReset }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const panelId = useId();
  const note = DEMO_NOTES[view] || DEMO_NOTES.operations;
  const partly = !isDemo && ["week", "dispatch"].includes(view);
  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => {
      if (event.type === "keydown" ? event.key === "Escape" : !wrap.current?.contains(event.target)) {
        setOpen(false);
        if (event.type === "keydown") wrap.current?.querySelector("button")?.focus();
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  useEffect(() => { setOpen(false); }, [view]);
  if (!isDemo && !partly) return null;
  return (
    <div className="demo-chip" ref={wrap}>
      <button type="button" className="demo-chip__button" aria-label={isDemo ? "Demo data" : "Partly demo"} aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((v) => !v)}>
        <span className="demo-chip__dot" aria-hidden="true" />{isDemo ? <>Demo<span className="demo-chip__more"> data</span></> : <>Partly<span className="demo-chip__more"> demo</span></>}
      </button>
      <div className="demo-chip__panel" id={panelId} hidden={!open} role="group" aria-label="About this data">
        <p><strong>{isDemo ? "Demo mode: sample data." : "Some figures here are samples."}</strong> {isDemo ? "Changes stay in this tab until you reset or reload." : null}</p>
        <p>{note.summary}</p>
        {note.soon.length ? <><p className="demo-chip__label">Coming soon</p><ul>{note.soon.map((item) => <li key={item}>{item}</li>)}</ul></> : null}
        {isDemo ? <p className="demo-chip__hint">Use Jump to find Riley Sample. Open Billing to see a pending deposit.</p> : null}
        {isDemo && onReset ? <button type="button" className="button button--ghost" onClick={() => { onReset(); setOpen(false); }}>Reset demo</button> : null}
      </div>
    </div>
  );
}
