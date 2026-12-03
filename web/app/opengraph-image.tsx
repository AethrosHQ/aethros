import { ImageResponse } from "next/og";
import { composeArt, readAsset } from "@/lib/art-server";
import { SAMPLE_SHADES } from "@/lib/samples";
import { multLabel, tierInfo } from "@/lib/tiers";
import { traitsFromSeed } from "@/lib/traits";

export const runtime = "nodejs";
export const alt = "Aethros: Summon a Shade. It holds real HYPE.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BG = "#07090D";
const SURFACE = "#0D1117";
const LINE = "#1E2632";
const FG = "#E6EDF3";
const MUTED = "#8B96A5";
const FAINT = "#5B6573";
const TILE = 172;

const geist = (file: string) => `node_modules/geist/dist/fonts/geist-sans/${file}`;
const geistMono = (file: string) => `node_modules/geist/dist/fonts/geist-mono/${file}`;
const SERIF = "node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff";
const dataUri = (buf: Buffer) => `data:image/png;base64,${buf.toString("base64")}`;

/** 1200×630 social image: the dark canvas, the sans headline with one serif word, three Shade tiles. */
export default async function OpenGraphImage() {
  const picks = [SAMPLE_SHADES[2], SAMPLE_SHADES[1], SAMPLE_SHADES[0]];
  const [semibold, mono, serif, ...arts] = await Promise.all([
    readAsset(geist("Geist-SemiBold.ttf")),
    readAsset(geistMono("GeistMono-Regular.ttf")),
    readAsset(SERIF),
    ...picks.map((s) => composeArt(traitsFromSeed(s.seed, s.tier), 512)),
  ]);

  return new ImageResponse(
    (
      <div style={{ width: 1200, height: 630, display: "flex", background: BG, position: "relative", fontFamily: "Geist" }}>
        {/* faint obol rings */}
        <svg width="900" height="900" viewBox="-450 -450 900 900" style={{ position: "absolute", right: -230, top: -135 }}>
          {[110, 170, 230, 290, 350, 410].map((r) => (
            <circle key={r} r={r} fill="none" stroke={LINE} strokeWidth="1" />
          ))}
        </svg>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "64px 0 60px 72px", width: 600 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <svg width="30" height="30" viewBox="0 0 32 32">
              <circle cx="16" cy="16" r="14.5" fill="none" stroke={FG} strokeWidth="1.5" />
              <path d="M15.8 8.6C19.5 8.6 21.7 11.3 21.7 14.9C21.7 18.5 21.4 21.1 22.2 23.6C19.4 24.1 16.3 23.9 13.8 22.8C11.3 21.7 10 19.6 10 16.9V14.6C10 11.1 12.3 8.6 15.8 8.6Z" fill={FG} />
              <ellipse cx="15.7" cy="15.2" rx="3.6" ry="3.3" fill={BG} />
              <circle cx="26.2" cy="5.6" r="1.6" fill="#E3A92F" />
            </svg>
            <span style={{ fontSize: 30, color: FG, letterSpacing: -1 }}>aethros</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 26 }}>
            <div style={{ display: "flex", flexDirection: "column", fontSize: 58, lineHeight: 1.04, color: FG, letterSpacing: -2.2 }}>
              <span>Summon a Shade.</span>
              <span style={{ display: "flex" }}>
                It holds real&nbsp;<span style={{ fontFamily: "Instrument Serif", letterSpacing: -0.5 }}>HYPE</span>.
              </span>
            </div>
            <span style={{ fontSize: 21, lineHeight: 1.45, color: MUTED, letterSpacing: -0.2, maxWidth: 500 }}>
              Commit-reveal gacha on Elysium. Each Shade is an ERC-6551 account that holds HYPE.
            </span>
          </div>
          <span style={{ fontFamily: "Geist Mono", fontSize: 17, color: FAINT }}>
            avg 0.85× · up to 8× on Mythic · 3,333 max supply
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12, position: "absolute", right: 56, top: 0, bottom: 0 }}>
          {picks.map((p, i) => {
            const t = tierInfo(p.tier);
            return (
              <div
                key={i}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  border: `1px solid ${LINE}`,
                  borderRadius: 10,
                  background: SURFACE,
                  overflow: "hidden",
                  marginTop: i === 1 ? -64 : 64,
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={dataUri(arts[i])} width={TILE} height={TILE} alt="" />
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "9px 11px",
                    borderTop: `1px solid ${LINE}`,
                    fontFamily: "Geist Mono",
                    fontSize: 13,
                    color: MUTED,
                  }}
                >
                  <span style={{ display: "flex", alignItems: "center", gap: 7 }}>
                    <span style={{ width: 7, height: 7, borderRadius: 7, background: t.color }} />
                    {t.name.toUpperCase()}
                  </span>
                  <span style={{ color: FAINT }}>{multLabel(t.multBps)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Geist", data: semibold, weight: 600, style: "normal" },
        { name: "Geist Mono", data: mono, weight: 400, style: "normal" },
        { name: "Instrument Serif", data: serif, weight: 400, style: "normal" },
      ],
    },
  );
}
