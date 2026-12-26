import { Icon } from "./icons";
import { rememberOpener } from "../lib/focusReturn";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

// One confirmation surface for every action that changes records or money.
// `ask({ title, question, details, will, willNot, confirmLabel })` resolves true or false.
// A detail is [label, value] or [label, value, tone]; tone "alert" or "warn" marks what needs a second look, with an icon.
const ConfirmContext = createContext(null);

function plainText({ title, question, details = [], will = [], willNot = [] }) {
  return [title, question, ...details.map(([label, value]) => `${label}: ${value}`),
    ...will.map((line) => `Will: ${line}`), ...willNot.map((line) => `Will not: ${line}`)].filter(Boolean).join("\n");
}

// Without a provider (server rendering, isolated tests) fall back to the browser's own prompt.
export function useConfirm() {
  const ask = useContext(ConfirmContext);
  return ask || (async (options) => (typeof window !== "undefined" && window.confirm ? window.confirm(plainText(options)) : false));
}

export function ConfirmProvider({ children }) {
  const [request, setRequest] = useState(null);
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);
  const opener = useRef(null);

  const ask = useCallback((options) => new Promise((resolve) => {
    opener.current = document.activeElement;
    rememberOpener(opener.current);
    setRequest((current) => {
      current?.resolve(false);
      return { options, resolve };
    });
  }), []);

  const settle = useCallback((answer) => {
    setRequest((current) => {
      current?.resolve(answer);
      return null;
    });
    dialogRef.current?.open && dialogRef.current.close();
    opener.current?.focus?.();
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (request && dialog && !dialog.open) {
      dialog.showModal();
      cancelRef.current?.focus();
    }
  }, [request]);

  const value = useMemo(() => ask, [ask]);
  const options = request?.options;

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      <dialog
        ref={dialogRef}
        className="confirm-sheet"
        aria-labelledby="confirm-sheet-title"
        aria-describedby={options?.question ? "confirm-sheet-question" : undefined}
        onCancel={(event) => { event.preventDefault(); settle(false); }}
        onClick={(event) => { if (event.target === dialogRef.current) settle(false); }}
      >
        {options ? (
          <div className="confirm-sheet__body">
            <h2 id="confirm-sheet-title">{options.title}</h2>
            {options.question ? <p id="confirm-sheet-question" className="confirm-sheet__question">{options.question}</p> : null}
            {options.details?.length ? (
              <dl className="confirm-sheet__details">
                {options.details.map(([label, detail, tone]) => <div key={label} data-tone={tone || undefined}><dt>{label}</dt><dd>{tone ? <Icon name="alert" size={16} /> : null}{detail}</dd></div>)}
              </dl>
            ) : null}
            <div className="confirm-sheet__effects">
              {options.will?.length ? (
                <section aria-label="This will">
                  <h3>This will</h3>
                  <ul>{options.will.map((line) => <li key={line}>{line}</li>)}</ul>
                </section>
              ) : null}
              {options.willNot?.length ? (
                <section aria-label="This will not">
                  <h3>This will not</h3>
                  <ul>{options.willNot.map((line) => <li key={line}>{line}</li>)}</ul>
                </section>
              ) : null}
            </div>
            <div className="confirm-sheet__actions">
              <button type="button" ref={cancelRef} className="button button--ghost" onClick={() => settle(false)}>Cancel</button>
              <button type="button" className="button button--primary" onClick={() => settle(true)}>{options.confirmLabel || "Confirm"}</button>
            </div>
          </div>
        ) : null}
      </dialog>
    </ConfirmContext.Provider>
  );
}
