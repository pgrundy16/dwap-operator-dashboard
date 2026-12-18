import { useCallback, useEffect, useRef, useState } from "react";
import { getSession, startSignIn, startStepUp, logout as apiLogout } from "./api";
import { useStableCallback } from "./useStable";

export const SESSION_EXPIRED = "Your session expired. Sign in again.";

// The provider returns here with a fixed, non-revealing marker. The reason a sign-in failed is only in the server audit log.
const RETURN_MESSAGES = {
  failed: "Sign-in could not be completed. Try again or ask an administrator to check your access.",
  unavailable: "Sign-in is temporarily unavailable. Try again shortly.",
};

/** Reads and clears the ?auth= marker so a reload does not repeat the message. */
function takeReturnMarker() {
  if (typeof window === "undefined") return "";
  const url = new URL(window.location.href);
  const marker = url.searchParams.get("auth");
  if (marker === null) return "";
  url.searchParams.delete("auth");
  window.history.replaceState(null, "", url.pathname + (url.search || "") + url.hash);
  return marker;
}

// Owns who is signed in: the first session check, sign-in, sign-out and the expiry countdown.
// `generation` changes every time the signed-in state changes. Anything started under an older generation
// (a list read, a save, a readback) must drop its result, so private data never returns after the sign-in screen.
export function useSession({ demo = false, onRestore } = {}) {
  const [state, setState] = useState(() => demo ? { status: "authenticated", expiresAt: null } : { status: "checking", expiresAt: null });
  const [loginError, setLoginError] = useState(() => demo ? "" : RETURN_MESSAGES[takeReturnMarker()] ?? "");
  const [operator, setOperator] = useState(null);
  const [stepUpUntil, setStepUpUntil] = useState(0);
  const [generation, setGeneration] = useState(0);
  const generationRef = useRef(0);
  const restore = useStableCallback((session) => onRestore?.(session));

  const advance = useCallback(() => {
    generationRef.current += 1;
    setGeneration(generationRef.current);
    return generationRef.current;
  }, []);

  const lock = useCallback((message = "") => {
    advance();
    setOperator(null);
    setState({ status: "locked", expiresAt: null });
    setLoginError(message);
  }, [advance]);

  useEffect(() => {
    if (demo) return undefined;
    let active = true;
    const started = generationRef.current;
    getSession()
      .then((session) => {
        if (!active || generationRef.current !== started) return;
        if (session.authenticated) {
          restore(session);
          advance();
          setOperator(session.operator);
          setStepUpUntil(session.stepUpUntil);
          setState({ status: "authenticated", expiresAt: session.expiresAt });
        } else setState({ status: "locked", expiresAt: null });
      })
      .catch((error) => {
        if (!active || generationRef.current !== started) return;
        setLoginError(error.message);
        setState({ status: "locked", expiresAt: null });
      });
    return () => { active = false; };
  }, [demo, advance, restore]);

  const { status, expiresAt } = state;
  useEffect(() => {
    if (status !== "authenticated" || !expiresAt) return undefined;
    const remaining = expiresAt * 1000 - Date.now();
    if (remaining <= 0) { lock(SESSION_EXPIRED); return undefined; }
    const timer = window.setTimeout(() => lock(SESSION_EXPIRED), remaining);
    const onVisible = () => { if (Date.now() >= expiresAt * 1000) lock(SESSION_EXPIRED); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [status, expiresAt, lock]);

  // Leaves for the identity provider's hosted sign-in. Nothing the person types is ever handled by this app.
  const signIn = useCallback(async () => {
    setLoginError("");
    const started = generationRef.current;
    try {
      await startSignIn();
    } catch (error) {
      if (generationRef.current === started) setLoginError(error.message);
    }
  }, []);

  // Fresh multi-factor confirmation before an administrator override. Leaves the page; the person repeats the action on return.
  const stepUp = useCallback(async () => { await startStepUp(); }, []);
  const hasFreshFactor = useCallback(() => Date.now() / 1000 < stepUpUntil, [stepUpUntil]);

  // Throws when the server cannot confirm the sign-out, and then the session stays open.
  const signOut = useCallback(async () => {
    await apiLogout();
    lock();
  }, [lock]);

  const isCurrent = useCallback((value) => generationRef.current === value, []);
  return {
    status, expiresAt, loginError, generation, operator, stepUp, hasFreshFactor,
    isChecking: status === "checking", isAuthenticated: status === "authenticated",
    signIn, signOut, lock, isCurrent,
  };
}
