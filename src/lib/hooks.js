import { useEffect } from "react";

// Small effects pulled out of App so the component reads as layout and state, and each can be tested or reused alone.

// Puts a count of items needing attention in the browser tab title, e.g. "(2) Operator Dashboard".
export function useDocumentTitle(baseTitle, count) {
  useEffect(() => {
    document.title = count ? `(${count}) ${baseTitle}` : baseTitle;
  }, [baseTitle, count]);
}

// Ctrl or Cmd plus K, from anywhere including inside a field, unless some other dialog is already open.
export function useJumpShortcut(enabled, onToggle) {
  useEffect(() => {
    if (!enabled) return undefined;
    function onKey(event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k" && !document.querySelector("dialog[open]:not(.palette)")) {
        event.preventDefault();
        onToggle();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [enabled, onToggle]);
}
