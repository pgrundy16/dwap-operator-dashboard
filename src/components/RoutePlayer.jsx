import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { RouteMap } from "./RouteMap";
import { Icon } from "./icons";
import { daySteps, truckAt } from "../lib/drive";
import { DEPOT, clockShort, driveMinutes, place } from "../lib/schedule";
import { torontoMinutes } from "../lib/dayStrip";

const DAY_SECONDS = 18; // how long a whole day takes to play

// The day on the map: a truck that stands where the plan says it should be at the chosen minute. Drag the day, or play
// it. The truck and the travelled line are moved directly, outside React, so the list beside the map never re-renders
// for a frame; React hears only when the minute shown or the current stop changes.
export function RoutePlayer({ rows, leave, home, back, isToday, onStop, ...map }) {
  const steps = useMemo(() => daySteps(rows.map(({ job, start, end, leg }) => {
    const pickup = place(job.pickupAddress); const dropoff = job.dropoffAddress ? place(job.dropoffAddress) : null;
    return { id: job.requestId, name: job.customerName, start, end, leg, pickup, dropoff, move: dropoff ? driveMinutes(pickup, dropoff) : 0 };
  }), DEPOT, back), [rows, back]);
  const first = steps[0]?.t0 ?? leave;
  const last = steps.at(-1)?.t1 ?? home;
  const truck = useRef(null);
  const trail = useRef(null);
  const clock = useRef(first);
  const [minute, setMinute] = useState(() => Math.round(first));
  const [playing, setPlaying] = useState(false);
  const [calm] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  const show = (value) => {
    clock.current = Math.min(last, Math.max(first, value));
    const now = truckAt(steps, clock.current);
    if (now) {
      truck.current?.setAttribute("transform", `translate(${now.x} ${now.y})`);
      if (now.side) truck.current?.firstElementChild?.setAttribute("data-side", now.side < 0 ? "left" : "right");
      trail.current?.setAttribute("stroke-dasharray", `${now.done} 100000`);
    }
    setMinute(Math.round(clock.current));
  };
  const showRef = useRef(show);
  useLayoutEffect(() => { showRef.current = show; });

  // A new day or order starts from the depot, or from the present when the day shown is under way.
  useLayoutEffect(() => {
    const present = torontoMinutes();
    setPlaying(false);
    showRef.current(isToday && present > first && present < last ? present : first);
  }, [steps, first, last, isToday]);

  useEffect(() => {
    if (!playing) return undefined;
    let frame = 0; let before = performance.now();
    const tick = (time) => {
      const next = clock.current + ((time - before) / 1000) * ((last - first) / DAY_SECONDS);
      before = time;
      showRef.current(next);
      if (next >= last) setPlaying(false);
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, first, last]);

  const now = truckAt(steps, minute);
  const stop = now && minute > first && minute < last ? now.step.stop : "";
  useEffect(() => { onStop(stop); }, [stop, onStop]);
  const label = minute >= last ? "Back at the depot" : minute <= first ? "Leaving the depot" : now?.step.label ?? "";

  function press() {
    if (calm) { // one step at a time instead of a moving picture
      const next = steps.find((step) => step.t1 > clock.current + 0.5);
      showRef.current(next ? next.t1 : first);
      return;
    }
    if (!playing && clock.current >= last) showRef.current(first);
    setPlaying((value) => !value);
  }

  return (
      <RouteMap {...map} trail={trail} truck={truck}>
      <div className="player">
        <button type="button" className="icon-button player__play" onClick={press} aria-label={calm ? "Go to the next step" : playing ? "Pause the day" : "Play the day"}>
          <Icon name={calm ? "chevronRight" : playing ? "pause" : "play"} />
        </button>
        <div className="player__day">
          <p className="player__now"><strong>{clockShort(minute)}</strong> <span>{label}</span></p>
          <input type="range" min={Math.round(first)} max={Math.round(last)} step={1} value={minute} aria-label="Time of day" aria-valuetext={`${clockShort(minute)}. ${label}`}
            style={{ "--at": `${((minute - first) / Math.max(1, last - first)) * 100}%` }}
            onChange={(event) => { setPlaying(false); showRef.current(Number(event.target.value)); }} />
        </div>
      </div>
      </RouteMap>
  );
}
