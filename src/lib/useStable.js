import { useCallback, useLayoutEffect, useRef } from "react";

// A function whose identity never changes but which always runs the latest closure. Lets memoised panels keep their
// props steady while the handlers they call read fresh state.
export function useStableCallback(fn) {
  const latest = useRef(fn);
  useLayoutEffect(() => { latest.current = fn; });
  return useCallback((...args) => latest.current(...args), []);
}
