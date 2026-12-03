import { useId } from "react";

// The Summoning Urn in the Porcelain style: an amphora drawn with one ink line, flat cel shading
// (one shadow tone per material), a cyan rim light from the Aether above, and a gold meander band.
// `half` draws only the left or right half (the shards of the reveal), on the same canvas.

export const URN_W = 120;
export const URN_H = 160;

const INK = "#0B1020";
const LINE = 2.6;
const BODY = "#24346A";
const BODY_SH = "#162147";
const GOLD = "#E3A92F";
const GOLD_SH = "#9C6A14";
const GOLD_HI = "#FFE08A";
const RIM = "#BFF6FF";
const POR = "#E9F1F2";
const POR_SH = "#A9C6CC";

const BODY_PATH = "M49 40C31 44 20 62 22 86C24 111 37 129 46 138H74C83 129 96 111 98 86C100 62 89 44 71 40Z";
const NECK_PATH = "M47 15H73L71 41H49Z";
const LIP_PATH = "M37 8C44 4.5 76 4.5 83 8L81 15C74 17.5 46 17.5 39 15Z";
const FOOT_PATH = "M45 137H75L80 150C70 153 50 153 40 150Z";

/** One Greek-key unit, 12 wide, on a band from y 79 to 93. */
const key = (x: number) => `M${x} 91V81H${x + 9}V88H${x + 4}V85`;
const MEANDER = Array.from({ length: 10 }, (_, i) => key(2 + i * 12)).join("");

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
  const id = useId().replace(/:/g, "");
  const bodyClip = `urn-body-${id}`;
  const halfClip = `urn-half-${id}`;
  return (
    <svg
      viewBox={`0 0 ${URN_W} ${URN_H}`}
      className={className}
      role="img"
      aria-label="The Summoning Urn"
      style={glow ? { filter: "drop-shadow(0 0 12px rgba(127,239,255,0.5))" } : undefined}
    >
      <defs>
        <clipPath id={bodyClip}>
          <path d={BODY_PATH} />
        </clipPath>
        {half && (
          <clipPath id={halfClip}>
            <rect x={half === "left" ? 0 : URN_W / 2} y={0} width={URN_W / 2} height={URN_H} />
          </clipPath>
        )}
      </defs>
      <g clipPath={half ? `url(#${halfClip})` : undefined} strokeLinejoin="round" strokeLinecap="round">
        {/* handles: ink outline under a body-coloured core */}
        <g fill="none">
          <path d="M50 23C32 20 24 31 30 52M70 23C88 20 96 31 90 52" stroke={INK} strokeWidth={9} />
          <path d="M50 23C32 20 24 31 30 52M70 23C88 20 96 31 90 52" stroke={BODY} strokeWidth={4} />
          <path d="M48 21.5C36 20 29 26 28.6 36" stroke={RIM} strokeWidth={1.4} opacity={0.75} />
        </g>

        {/* neck */}
        <path d={NECK_PATH} fill={BODY} />
        <path d="M64 15H73L71 41H64Z" fill={BODY_SH} />
        <path d={NECK_PATH} fill="none" stroke={INK} strokeWidth={LINE} />

        {/* body, cel-shaded, with the meander band and a Shade painted on the shoulder */}
        <path d={BODY_PATH} fill={BODY} />
        <g clipPath={`url(#${bodyClip})`}>
          <path d="M66 36C92 46 104 80 92 112C86 126 78 134 70 142H110V36Z" fill={BODY_SH} />
          <path d="M31 56C26 70 25.5 88 29 106" fill="none" stroke={RIM} strokeWidth={2.2} opacity={0.85} />
          <rect x={0} y={77} width={URN_W} height={18} fill={GOLD} />
          <rect x={68} y={77} width={52} height={18} fill={GOLD_SH} opacity={0.55} />
          <path d={MEANDER} fill="none" stroke={INK} strokeWidth={1.8} strokeLinecap="butt" strokeLinejoin="miter" />
          <path d="M0 77H120M0 95H120" stroke={INK} strokeWidth={LINE} />
          <path d="M0 100.5H120" stroke={GOLD} strokeWidth={1.6} />
        </g>
        {/* the Shade emblem: hooded teardrop with a void face */}
        <path
          d="M59.5 50C64.6 50 67.6 53.7 67.6 58.7C67.6 63.6 67.2 66.6 70 71.2C64.6 71.6 60.2 71 56.6 69C53.6 67.2 51.6 64 51.6 59.6V58.4C51.6 53.6 54.6 50 59.5 50Z"
          fill={POR}
          stroke={INK}
          strokeWidth={1.6}
        />
        <path d="M66.9 61.6C67.2 65.6 67.9 68.4 70 71.2C67 71.4 64.2 71.2 61.8 70.6C64.8 69.6 66.8 66.4 66.9 61.6Z" fill={POR_SH} />
        <ellipse cx={59.4} cy={58.6} rx={4.8} ry={4.3} fill={INK} />
        <circle cx={57.6} cy={58.8} r={1.1} fill={RIM} />
        <circle cx={61.4} cy={58.8} r={1.1} fill={RIM} />
        <path d={BODY_PATH} fill="none" stroke={INK} strokeWidth={LINE} />

        {/* foot and lip in gold */}
        <path d={FOOT_PATH} fill={GOLD} />
        <path d="M66 137H75L80 150C76 151.3 71 152 66 152.4Z" fill={GOLD_SH} />
        <path d={FOOT_PATH} fill="none" stroke={INK} strokeWidth={LINE} />
        <path d={LIP_PATH} fill={GOLD} />
        <path d="M66 6C72 6.2 79 6.8 83 8L81 15C77 16.2 72 16.8 66 17.2Z" fill={GOLD_SH} />
        <path d="M41 9.4C48 7.6 56 7 62 7" fill="none" stroke={GOLD_HI} strokeWidth={1.6} />
        <path d={LIP_PATH} fill="none" stroke={INK} strokeWidth={LINE} />
      </g>

      {cracked && (
        <g
          className="urn-crack"
          clipPath={half ? `url(#${halfClip})` : undefined}
          fill="none"
          stroke="#F7FEFF"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ filter: "drop-shadow(0 0 3px #7fefff) drop-shadow(0 0 8px rgba(127,239,255,0.7))" }}
        >
          <path pathLength={60} d="M60 30L55 48L66 60L54 78L61 96L49 114L55 134" />
          <path pathLength={60} d="M54 78L38 84L32 102" />
          <path pathLength={60} d="M66 60L82 54L88 42" />
          <path pathLength={60} d="M61 96L78 106L82 124" />
        </g>
      )}
    </svg>
  );
}
