import { useEffect, useRef, useState } from "react";

// Eases between saved values. It only ever animates toward a figure the app already holds.
export function AnimatedNumber({ value, format = String }) {
  const [shown, setShown] = useState(value);
  const previous = useRef(value);
  useEffect(() => {
    const from = previous.current;
    previous.current = value;
    if (from === value || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(value);
      return undefined;
    }
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const progress = Math.min((now - start) / 240, 1);
      setShown(progress === 1 ? value : Math.round(from + (value - from) * progress));
      if (progress < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return format(shown);
}
