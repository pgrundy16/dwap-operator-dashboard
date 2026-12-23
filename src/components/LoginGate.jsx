import { useRef, useState } from "react";
import { BrandMark } from "./BrandMark";
import { BRAND } from "../lib/brand";
import "./LoginGate.css";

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
        <section className="auth__brand" aria-label="About this dashboard">
          <BrandMark className="auth__brand-mark" />
          <svg className="auth__route" viewBox="0 0 320 120" fill="none" aria-hidden="true" focusable="false">
            <path className="auth__road" d="M22 94H96a16 16 0 0 0 16-16V42a16 16 0 0 1 16-16h64a16 16 0 0 1 16 16v20a16 16 0 0 0 16 16h62" />
            <circle className="auth__from" cx="22" cy="94" r="9" />
            <rect className="auth__to" x="282" y="70" width="16" height="16" rx="3" />
          </svg>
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
