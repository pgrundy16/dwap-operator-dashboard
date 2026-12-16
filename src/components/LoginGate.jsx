import { useEffect, useRef, useState } from "react";
import { BrandMark } from "./BrandMark";
import "./LoginGate.css";

// The gateway words this as "passphrase"; the sign-in screen calls the same credential a password.
const REJECTED = "Incorrect passphrase.";

function EyeIcon({ crossed }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
      {crossed ? <path d="M4 4l16 16" /> : null}
    </svg>
  );
}

const montrealTime = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return <time dateTime={now.toISOString()}>MTL {montrealTime.format(now)}</time>;
}

export function LoginGate({ onUnlock, errorMessage, isCheckingSession = false }) {
  const [value, setValue] = useState("");
  const [isVisible, setIsVisible] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const inputRef = useRef(null);
  const pendingRef = useRef(false);
  const isRejected = errorMessage === REJECTED;

  // Mirrors the visible state below; the messages themselves carry the announcements.
  const [tone, status] = isCheckingSession ? ["busy", "Checking session"]
    : isPending ? ["busy", "Verifying"]
    : isRejected ? ["error", "Check password"]
    : errorMessage ? ["error", "Attention"]
    : ["ready", "Ready"];

  async function handleSubmit(event) {
    event.preventDefault();
    if (pendingRef.current) return;
    pendingRef.current = true;
    setIsPending(true);
    setIsVisible(false);
    try {
      await onUnlock(value);
    } finally {
      pendingRef.current = false;
      setIsPending(false);
      // Unmounted after a successful sign-in; otherwise return to the field to retry.
      inputRef.current?.focus();
    }
  }

  return (
    <main className="auth">
      <div className="auth__card">
        <header className="auth__bar">
          <span>Operator access</span>
          <Clock />
        </header>

        <section className="auth__brand" aria-label="About this dashboard">
          <BrandMark className="auth__brand-mark" />
          <p className="auth__wordmark">Dude With a Pickup</p>
          <p className="auth__purpose">
            The Montreal operator dashboard for reviewing requests, recording quotes and deposits,
            scheduling jobs, and keeping customers informed.
          </p>
        </section>

        <section className="auth__panel">
          <div className="auth__content">
            <BrandMark className="auth__mark" />
            <p className="auth__wordmark auth__wordmark--compact">Dude With a Pickup</p>
            <h1>Welcome back</h1>

            {isCheckingSession ? (
              <p className="auth__checking" role="status">
                <span className="auth__spinner" aria-hidden="true" />
                Checking your session…
              </p>
            ) : (
              <>
                <p className="auth__prompt">Sign in with your password to open the dashboard.</p>
                <form className="auth__form" onSubmit={handleSubmit} aria-busy={isPending}>
                  <label htmlFor="passphrase">Password</label>
                  <div className="auth__field">
                    <input
                      ref={inputRef}
                      id="passphrase"
                      type={isVisible ? "text" : "password"}
                      value={value}
                      onChange={(event) => setValue(event.target.value)}
                      autoComplete="current-password"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      readOnly={isPending}
                      aria-invalid={isRejected || undefined}
                      aria-describedby={errorMessage ? "auth-error" : undefined}
                    />
                    <button
                      type="button"
                      className="auth__reveal"
                      onClick={() => setIsVisible((visible) => !visible)}
                      aria-label={isVisible ? "Hide password" : "Show password"}
                      aria-controls="passphrase"
                      disabled={isPending}
                    >
                      <EyeIcon crossed={isVisible} />
                    </button>
                  </div>
                  {errorMessage && !isPending ? (
                    <p className="auth__error" id="auth-error" role="alert">
                      {isRejected ? "Incorrect password." : errorMessage}
                    </p>
                  ) : null}
                  <button type="submit" className="auth__submit" aria-disabled={isPending || undefined}>
                    {isPending ? <span className="auth__spinner" aria-hidden="true" /> : null}
                    <span aria-live="polite">{isPending ? "Signing in…" : "Sign in"}</span>
                  </button>
                </form>
              </>
            )}
          </div>
        </section>

        <footer className="auth__bar auth__bar--foot">
          <span className={`auth__status auth__status--${tone}`} aria-hidden="true">{status}</span>
          <span className="auth__coords" aria-hidden="true">45.5019° N&ensp;73.5674° W</span>
        </footer>
      </div>
    </main>
  );
}
