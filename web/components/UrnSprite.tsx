import type { ReactElement } from "react";
// The Summoning Urn as crisp pixel art. Left halves are mirrored, with the right side shaded.
const LEFT = [
  "....kkkkkk",
  "...kGGGGGG",
  "...kgggggg",
  "....kkdddd",
  ".....knnnn",
  ".kkk.knhnn",
  "kGgdkknhnn",
  "kg.kknhnnn",
  "kg.knhnnnn",
  ".kkknhnnnn",
  "..knhnnnnn",
  ".kgGgggggg",
  ".knhntnnnt",
  ".knttttntt",
  ".knhntnnnt",
  ".kgGgggggg",
  ".knhnnnnnn",
  ".knhnnnnnn",
  "..knhnnnnn",
  "..knhnnnnn",
  "...knhnnnn",
  "....kknnnn",
  "......kddd",
  ".....kgGgg",
  ".....kkkkk",
];

const COLORS: Record<string, string> = {
  k: "#140d26",
  G: "#f6d36b",
  g: "#d9a23a",
  d: "#8a5a12",
  n: "#1d2a5c",
  N: "#141d44",
  h: "#33478f",
  t: "#5eead4",
  T: "#2fb8a6",
};

const SHADE: Record<string, string> = { n: "N", h: "n", t: "T", G: "g" };

const ROWS = LEFT.map((l) => l + [...l].reverse().map((c) => SHADE[c] ?? c).join(""));
export const URN_W = 20;
export const URN_H = ROWS.length;

function pixels(fromX: number, toX: number) {
  const rects: ReactElement[] = [];
  ROWS.forEach((row, y) => {
    for (let x = fromX; x < toX; x++) {
      const c = row[x];
      if (c === "." || !COLORS[c]) continue;
      rects.push(<rect key={`${x}-${y}`} x={x} y={y} width={1.02} height={1.02} fill={COLORS[c]} />);
    }
  });
  return rects;
}

export function UrnSprite({
  className = "",
  half,
  cracked = false,
  glow = false,
}: {
  className?: string;
  half?: "left" | "right";
  cracked?: boolean;
  glow?: boolean;
}) {
  const [from, to] = half === "left" ? [0, 10] : half === "right" ? [10, 20] : [0, 20];
  return (
    <svg
      viewBox={`0 0 ${URN_W} ${URN_H}`}
      className={className}
      shapeRendering="crispEdges"
      role="img"
      aria-label="The Summoning Urn"
      style={glow ? { filter: "drop-shadow(0 0 10px rgba(127,239,255,0.55))" } : undefined}
    >
      {pixels(from, to)}
      {cracked && (
        <g className="urn-crack" fill="none" stroke="#d9fbff" strokeWidth={0.7} strokeLinecap="square" style={{ filter: "drop-shadow(0 0 1px #7fefff)" }}>
          <path d="M10 5 L9 8 L11 10 L9 13 L10 16 L8 19" />
          <path d="M9 13 L6 14 L5 17" />
          <path d="M11 10 L14 9 L15 7" />
          <path d="M10 16 L13 18 L14 21" />
        </g>
      )}
    </svg>
  );
}
