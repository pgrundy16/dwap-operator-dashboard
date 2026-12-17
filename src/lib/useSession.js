import { useCallback, useEffect, useRef, useState } from "react";
import { getSession, login as apiLogin, logout as apiLogout } from "./api";
import { useStableCallback } from "./useStable";

export const SESSION_EXPIRED = "Your session expired. Sign in again.";

// Owns who is signed in: the first session check, sign-in, sign-out and the expiry countdown.
// `generation` changes every time the signed-in state changes. Anything started under an older generation
// (a list read, a save, a readback) must drop its result, so private data never returns after the sign-in screen.
export function useSession({ demo = false, onRestore } = {}) {
  const [state, setState] = useState(() => demo ? { status: "authenticated", expiresAt: null } : { status: "checking", expiresAt: null });
  const [loginError, setLoginError] = useState("");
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

  const signIn = useCallback(async (passphrase) => {
    setLoginError("");
    const started = generationRef.current;
    try {
      const session = await apiLogin(passphrase);
      if (generationRef.current !== started) return;
      advance();
      setState({ status: "authenticated", expiresAt: session.expiresAt });
    } catch (error) {
      if (generationRef.current === started) setLoginError(error.message);
    }
  }, [advance]);

  // Throws when the server cannot confirm the sign-out, and then the session stays open.
  const signOut = useCallback(async () => {
    await apiLogout();
    lock();
  }, [lock]);

  const isCurrent = useCallback((value) => generationRef.current === value, []);
  return {
    status, expiresAt, loginError, generation,
    isChecking: status === "checking", isAuthenticated: status === "authenticated",
    signIn, signOut, lock, isCurrent,
  };
}
