/**
 * The one background motif: concentric "obol" rings drawn as hairlines, with a tick-marked dial.
 * Static, except one dashed ring that turns very slowly (stopped under reduced motion).
 */
export function ObolRings({ className = "" }: { className?: string }) {
  const rings = [90, 140, 190, 240, 290, 340, 390];
  const ticks = Array.from({ length: 72 }, (_, i) => i * 5);
  return (
    <svg viewBox="-400 -400 800 800" className={className} aria-hidden fill="none">
      <defs>
        <radialGradient id="obol-fade" r="0.5">
          <stop offset="0.35" stopColor="#fff" stopOpacity="1" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <mask id="obol-mask">
          <rect x="-400" y="-400" width="800" height="800" fill="url(#obol-fade)" />
        </mask>
      </defs>
      <g mask="url(#obol-mask)">
        {rings.map((r, i) => (
          <circle key={r} r={r} stroke={i % 2 ? "#1E2632" : "#263040"} strokeWidth={1} />
        ))}
        <g stroke="#263040" strokeWidth={1}>
          {ticks.map((a) => {
            const long = a % 30 === 0;
            const rad = (a * Math.PI) / 180;
            const r1 = 290;
            const r2 = long ? 310 : 298;
            return (
              <line
                key={a}
                x1={(Math.cos(rad) * r1).toFixed(2)}
                y1={(Math.sin(rad) * r1).toFixed(2)}
                x2={(Math.cos(rad) * r2).toFixed(2)}
                y2={(Math.sin(rad) * r2).toFixed(2)}
              />
            );
          })}
        </g>
        <g className="origin-center animate-ring-spin" style={{ transformBox: "view-box" }}>
          <circle r={215} stroke="#2E3A4A" strokeWidth={1} strokeDasharray="2 10" />
        </g>
        <line x1={-400} y1={0} x2={400} y2={0} stroke="#1E2632" strokeWidth={1} />
        <line x1={0} y1={-400} x2={0} y2={400} stroke="#1E2632" strokeWidth={1} />
      </g>
    </svg>
  );
}
