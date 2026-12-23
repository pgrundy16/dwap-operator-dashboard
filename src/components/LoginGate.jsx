import { useRef, useState } from "react";
import { BrandMark } from "./BrandMark";
import { BRAND } from "../lib/brand";
import "./LoginGate.css";

// The day board that opens every page, drawn empty: hour lines, a few blocks and the "now" line. No names, no data.
function BoardDrawing() {
  const blocks = [[60, 0, 150], [250, 0, 210], [140, 1, 120], [330, 1, 90], [20, 2, 180], [300, 2, 240], [200, 3, 130], [90, 4, 160], [380, 4, 120]];
  return (
    <svg className="auth__board" viewBox="0 0 560 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      {Array.from({ length: 8 }, (_, i) => <path key={i} className="auth__hour" d={`M${i * 80} 0V300`} />)}
      {blocks.map(([x, row, w]) => <rect key={`${x}-${row}`} className="auth__block" x={x} y={14 + row * 58} width={w} height={40} rx={4} />)}
      <path className="auth__now" d="M292 0V300" />
    </svg>
  );
}

// Sign-in is hosted by the identity provider (individual account, password and a second factor). This screen only starts it.
export function LoginGate({ onUnlock, errorMessage, isCheckingSession = false }) {
  const [isPending, setIsPending] = useState(false);
  const pendingRef = useRef(false);

  async function handleStart() {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setIsPending(true);
    try {
      await onUnlock();
    } finally {
      // A successful start navigates away; stay usable if it did not.
      pendingRef.current = false;
      setIsPending(false);
    }
  }

  return (
    <main className="auth">
      <div className="auth__card">
        <section className="auth__brand ink" aria-label="About this dashboard">
          <BoardDrawing />
          <BrandMark className="auth__brand-mark" />
          <p className="auth__purpose">
            Your operator dashboard for reviewing requests, recording quotes and deposits,
            scheduling jobs, and keeping customers informed.
          </p>
        </section>

        <section className="auth__panel">
          <div className="auth__content">
            <h1>Sign in to {BRAND.productName}</h1>

            {isCheckingSession ? (
              <p className="auth__checking" role="status">
                <span className="auth__spinner" aria-hidden="true" />
                Checking your session…
              </p>
            ) : (
              <>
                <p className="auth__prompt">Use your own account. You will confirm with a second factor.</p>
                {errorMessage && !isPending ? (
                  <p className="auth__error" id="auth-error" role="alert">{errorMessage}</p>
                ) : null}
                <button type="button" className="auth__submit" onClick={handleStart} aria-disabled={isPending || undefined} aria-describedby={errorMessage ? "auth-error" : undefined}>
                  {isPending ? <span className="auth__spinner" aria-hidden="true" /> : null}
                  <span aria-live="polite">{isPending ? "Opening sign-in…" : "Continue to sign in"}</span>
                </button>
                <p className="auth__help">No access yet, or lost your device? Ask a dashboard administrator.</p>
              </>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
