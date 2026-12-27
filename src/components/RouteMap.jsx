import { useEffect, useId, useRef, useState } from "react";

// A monochrome street-map drawing in the dashboard's own tones. It is a stylised stand-in: streets are generated, the
// route is routed along a grid, and distances are estimates. Swap the body for a real map provider when one is chosen.
const GRID = 56;

function backdrop() {
  const lines = [];
  for (let x = -400; x <= 1400; x += GRID) {
    const jitter = ((x * 7919) % 5) * 1.5;
    lines.push(<line key={`v${x}`} className={x % (GRID * 4) === 0 ? "map__arterial" : "map__street"} x1={x + jitter} y1={-300} x2={x + jitter} y2={940} />);
  }
  for (let y = -300; y <= 940; y += GRID * 0.9) {
    lines.push(<line key={`h${y}`} className={Math.round(y / (GRID * 0.9)) % 4 === 0 ? "map__arterial" : "map__street"} x1={-400} y1={y} x2={1400} y2={y} />);
  }
  return lines;
}

export function routeSegments(points) {
  // Elbow routing: horizontal then vertical, which reads as driving along a street grid.
  return points.slice(1).map((p, i) => {
    const a = points[i];
    return `M${a.x} ${a.y} L${p.x} ${a.y} L${p.x} ${p.y}`;
  }).join(" ");
}

export function RouteMap({ stops = [], path, label, aspect = 1.9, showLabels = true, trail, truck, children }) {
  const id = useId().replace(/:/g, "");
  const figRef = useRef(null);
  const [box, setBox] = useState({ w: 640, h: 340 });
  useEffect(() => {
    const el = figRef.current; if (!el || typeof ResizeObserver === "undefined") return undefined;
    const svg = el.querySelector("svg"); if (!svg) return undefined;
    const ro = new ResizeObserver(([entry]) => setBox({ w: Math.max(200, entry.contentRect.width), h: Math.max(120, entry.contentRect.height) }));
    ro.observe(svg); return () => ro.disconnect();
  }, []);
  const pts = path || stops;
  // A leg is loaded from a job's pickup to its dropoff. Points with no kind (one job on its own) are that leg.
  const legs = pts.slice(1).map((to, i) => ({ d: routeSegments([pts[i], to]), empty: Boolean(to.kind) && !(pts[i].kind === "pickup" && to.kind === "dropoff") }));
  const hasEmpty = legs.some((leg) => leg.empty);
  const xs = pts.map((p) => p.x); const ys = pts.map((p) => p.y);
  const minX = Math.min(...xs, 500); const maxX = Math.max(...xs, 500);
  const minY = Math.min(...ys, 330); const maxY = Math.max(...ys, 330);
  const hasPts = pts.length > 0;
  let w = hasPts ? Math.max(maxX - minX + 220, 420) : 1000;
  let h = hasPts ? Math.max(maxY - minY + 160, 260) : 560;
  if (w / h < aspect) w = h * aspect; else h = w / aspect;
  const cx = hasPts ? (minX + maxX) / 2 : 500; const cy = hasPts ? (minY + maxY) / 2 : 330;
  const view = `${cx - w / 2} ${cy - h / 2} ${w} ${h}`;
  const scale = w / 1000;
  const u = 1 / Math.max(box.w / w, box.h / h); // SVG units per screen pixel, so labels stay 12px or more at any width
  return (
    <figure className="route-map" ref={figRef}>
      <svg viewBox={view} role="img" aria-label={label || "Route map, demo estimate"} preserveAspectRatio="xMidYMid slice">
        <defs>
          <pattern id={`${id}h`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line className="map__hatch" x1="0" y1="0" x2="0" y2="8" /></pattern>
        </defs>
        <rect className="map__ground" x={-400} y={-300} width={1800} height={1240} />
        <path className="map__park" d="M120 90 h170 v110 h-170z M760 430 h130 v90 h-130z" />
        <path className="map__water" d="M-400 470 C-100 420 150 560 380 500 S760 380 1000 470 S1250 560 1400 500 V940 H-400Z" />
        <path className="map__water" d="M-400 470 C-100 420 150 560 380 500 S760 380 1000 470 S1250 560 1400 500 V940 H-400Z" fill={`url(#${id}h)`} />
        {backdrop()}
        {hasPts ? <>
          <path className="map__casing" d={routeSegments(pts)} style={{ strokeWidth: 11 * scale }} />
          {legs.filter((leg) => leg.empty).map((leg) => <path key={leg.d} className="map__route map__route--empty" d={leg.d} style={{ strokeWidth: 3.5 * scale, strokeDasharray: `${9 * scale} ${9 * scale}` }} />)}
          {legs.filter((leg) => !leg.empty).map((leg) => <path key={leg.d} className="map__route" d={leg.d} style={{ strokeWidth: 5 * scale }} />)}
          {trail ? <path ref={trail} className="map__trail" d={routeSegments(pts).replace(/ M[^L]*/g, " ")} style={{ strokeWidth: 5 * scale }} /> : null}
        </> : null}
        <g className="map__depot" transform={`translate(${500} ${330})`}>
          <circle r={Math.max(9 * scale, 8 * u)} /><circle r={Math.max(3 * scale, 3 * u)} />
          {showLabels ? <text textAnchor="middle" y={Math.max(9 * scale, 8 * u) + 16 * u} style={{ fontSize: 12.5 * u }}>Depot</text> : null}
        </g>
        {stops.map((s, i) => (
          <g key={s.id || i} className={`map__pin map__pin--${s.kind}`} transform={`translate(${s.x} ${s.y})`}>
            {s.kind === "dropoff" ? <rect x={-Math.max(9 * scale, 10 * u)} y={-Math.max(9 * scale, 10 * u)} width={2 * Math.max(9 * scale, 10 * u)} height={2 * Math.max(9 * scale, 10 * u)} /> : <circle r={Math.max(10 * scale, 11 * u)} />}
            <text className="map__n" textAnchor="middle" y={4.5 * u} style={{ fontSize: 12.5 * u }}>{s.n ?? (s.kind === "dropoff" ? "B" : "A")}</text>
            {showLabels && s.tag ? <text className="map__tag" x={14 * u} y={-12 * u} style={{ fontSize: 12.5 * u }}>{s.tag}</text> : null}
          </g>
        ))}
        {truck ? <g ref={truck} className="map__truck" aria-hidden="true"><g data-side="right"><g transform={`scale(${1.05 * u})`}>
          <circle r="19" />
          <path className="map__truck-box" d="M-12.5 -8 h14 v12 h-14z" /><path className="map__truck-cab" d="M1.5 -4 h5.5 l4.5 4.5 v3.5 h-10z" />
          <circle className="map__truck-wheel" cx="-6.5" cy="5.5" r="3" /><circle className="map__truck-wheel" cx="6" cy="5.5" r="3" />
        </g></g></g> : null}
      </svg>
      {children}
      <figcaption className="route-map__note">Demo map. Streets and times are estimates{truck ? ", and the truck is where the plan puts it, not tracked" : ""}.{hasEmpty ? " Dashed lines are driven empty." : ""}</figcaption>
    </figure>
  );
}
