import { ImageResponse } from "next/og";
import { composeArt, FIGURE_LAYERS, IMAGE_CACHE, NO_STORE, readAsset } from "@/lib/art-server";
import { formatHypeFixed } from "@/lib/format";
import { parseId, readShade, type ShadeData } from "@/lib/shade";
import { tierInfo } from "@/lib/tiers";

export const runtime = "nodejs";
export const revalidate = 60;

const SIZE = 1000;
const FRAME = 10;
const BAND = 140;
// The background is full-bleed; the Shade itself is drawn a little smaller and lifted so its whole
// silhouette, tail included, stays clear of the bottom band.
const FIGURE = 840;
const FIGURE_LEFT = 50; // the Shade leans right; this centres its silhouette
const FIGURE_TOP = 16;
const INK = "#0B1020";
const PORCELAIN = "#E9F1F2";
const MIST = "#9AA6C2";

const cinzel = (weight: 400 | 700) => `node_modules/@fontsource/cinzel/files/cinzel-latin-${weight}-normal.woff`;
const mono = (weight: 500 | 700) => `node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-${weight}-normal.woff`;
const dataUri = (mime: string, buf: Buffer) => `data:${mime};base64,${buf.toString("base64")}`;

/** The value glyph: a faceted diamond (◈), drawn so it does not depend on font coverage. */
function Diamond({ size, color, shade }: { size: number; color: string; shade: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40">
      <path d="M20 1 L39 20 L20 39 L1 20 Z" fill={color} />
      <path d="M20 1 L39 20 L20 20 Z" fill="#ffffff" fillOpacity="0.35" />
      <path d="M20 39 L1 20 L20 20 Z" fill={shade} fillOpacity="0.55" />
      <path d="M20 11 L29 20 L20 29 L11 20 Z" fill={INK} />
      <path d="M20 15.5 L24.5 20 L20 24.5 L15.5 20 Z" fill={color} />
    </svg>
  );
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: raw } = await params;
  const id = parseId(raw);
  const notFound = () => Response.json({ error: "Shade not found" }, { status: 404 });
  if (id === null) return notFound();

  let shade: ShadeData | null;
  try {
    shade = await readShade(id);
  } catch {
    return Response.json({ error: "Chain unavailable" }, { status: 502, headers: NO_STORE });
  }
  if (!shade) return notFound();

  let background: Buffer, figure: Buffer, cinzelRegular: Buffer, cinzelBold: Buffer, monoMedium: Buffer, monoBold: Buffer;
  try {
    [background, figure, cinzelRegular, cinzelBold, monoMedium, monoBold] = await Promise.all([
      composeArt(shade.traits, SIZE, ["background"]),
      composeArt(shade.traits, FIGURE, FIGURE_LAYERS),
      readAsset(cinzel(400)),
      readAsset(cinzel(700)),
      readAsset(mono(500)),
      readAsset(mono(700)),
    ]);
  } catch {
    return Response.json({ error: "Card rendering failed" }, { status: 500, headers: NO_STORE });
  }

  const tier = tierInfo(shade.tier);
  const number = shade.id.toString().padStart(4, "0");
  const [whole, frac] = formatHypeFixed(shade.value, 2, 4).split(".");
  // Metal frame in the tier colour; Mythic gets an iridescent foil instead.
  const metal =
    shade.tier >= 4
      ? "linear-gradient(135deg, #F7FEFF 0%, #BFF6FF 18%, #8FD8F0 34%, #C9B8FF 50%, #FFE08A 66%, #BFF6FF 82%, #F7FEFF 100%)"
      : `linear-gradient(135deg, ${tier.hi} 0%, ${tier.color} 22%, ${tier.lo} 48%, ${tier.color} 70%, ${tier.hi} 100%)`;

  return new ImageResponse(
    (
      <div style={{ width: SIZE, height: SIZE, display: "flex", position: "relative", backgroundImage: metal, border: `1px solid ${tier.lo}` }}>
        {/* full-bleed art, clipped by the frame */}
        <div
          style={{
            position: "absolute",
            left: FRAME,
            top: FRAME,
            width: SIZE - 2 * FRAME,
            height: SIZE - 2 * FRAME,
            display: "flex",
            overflow: "hidden",
            background: INK,
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={dataUri("image/png", background)}
            width={SIZE}
            height={SIZE}
            alt=""
            style={{ position: "absolute", left: -FRAME, top: -FRAME }}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={dataUri("image/png", figure)}
            width={FIGURE}
            height={FIGURE}
            alt=""
            style={{ position: "absolute", left: FIGURE_LEFT, top: FIGURE_TOP }}
          />

          {/* № plate */}
          <div
            style={{
              position: "absolute",
              left: 26,
              top: 26,
              display: "flex",
              alignItems: "center",
              height: 50,
              padding: "0 20px 0 18px",
              borderRadius: 25,
              background: "rgba(11,16,32,0.82)",
              border: `1.5px solid ${tier.color}`,
              color: PORCELAIN,
              fontFamily: "Cinzel",
            }}
          >
            <div style={{ display: "flex", fontSize: 24, fontWeight: 700, lineHeight: 1 }}>N</div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginLeft: 1, marginTop: -8 }}>
              <div style={{ display: "flex", fontSize: 15, fontWeight: 700, lineHeight: 1 }}>o</div>
              <div style={{ display: "flex", width: 10, height: 2, marginTop: 1, background: PORCELAIN }} />
            </div>
            <div style={{ display: "flex", marginLeft: 10, fontSize: 24, fontWeight: 700, letterSpacing: 3, lineHeight: 1 }}>
              {number}
            </div>
          </div>

          {/* bottom band */}
          <div
            style={{
              position: "absolute",
              left: 0,
              bottom: 0,
              width: SIZE - 2 * FRAME,
              height: BAND,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "0 40px 0 40px",
              backgroundImage: "linear-gradient(180deg, rgba(11,16,32,0.82), rgba(11,16,32,0.92))",
              borderTop: `2px solid ${tier.color}`,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", justifyContent: "center" }}>
              <div
                style={{
                  display: "flex",
                  fontFamily: "Cinzel",
                  fontWeight: 700,
                  fontSize: 46,
                  letterSpacing: 5,
                  lineHeight: 1,
                  color: tier.color,
                }}
              >
                {tier.name.toUpperCase()}
              </div>
              <div
                style={{
                  display: "flex",
                  marginTop: 12,
                  fontFamily: "Cinzel",
                  fontWeight: 400,
                  fontSize: 19,
                  letterSpacing: 4,
                  lineHeight: 1,
                  color: MIST,
                }}
              >
                {`HARVESTED ${shade.harvests}×`}
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center" }}>
              <Diamond size={46} color={tier.color} shade={tier.lo} />
              <div
                style={{
                  display: "flex",
                  alignItems: "baseline",
                  marginLeft: 18,
                  fontFamily: "JetBrains Mono",
                  color: "#F7FEFF",
                  lineHeight: 1,
                }}
              >
                <div style={{ display: "flex", fontSize: 72, fontWeight: 700, letterSpacing: -2 }}>{whole}</div>
                {/* mono digits, proportional point */}
                <div style={{ display: "flex", fontSize: 72, fontWeight: 700, margin: "0 -12px 0 -10px" }}>.</div>
                <div style={{ display: "flex", fontSize: 72, fontWeight: 700, letterSpacing: -2 }}>{frac}</div>
                <div style={{ display: "flex", marginLeft: 14, fontSize: 28, fontWeight: 500, letterSpacing: 2, color: MIST }}>
                  HYPE
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* jewel clasp on the band's top edge */}
        <div
          style={{
            position: "absolute",
            left: SIZE / 2 - 11,
            top: SIZE - FRAME - BAND - 11,
            width: 22,
            height: 22,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            transform: "rotate(45deg)",
            background: INK,
            border: `2px solid ${tier.color}`,
          }}
        >
          <div style={{ display: "flex", width: 8, height: 8, background: tier.color }} />
        </div>

        {/* hairline between the metal frame and the art */}
        <div
          style={{
            position: "absolute",
            left: FRAME,
            top: FRAME,
            width: SIZE - 2 * FRAME,
            height: SIZE - 2 * FRAME,
            display: "flex",
            border: "1.5px solid rgba(11,16,32,0.7)",
          }}
        />
      </div>
    ),
    {
      width: SIZE,
      height: SIZE,
      fonts: [
        { name: "Cinzel", data: cinzelRegular, weight: 400, style: "normal" },
        { name: "Cinzel", data: cinzelBold, weight: 700, style: "normal" },
        { name: "JetBrains Mono", data: monoMedium, weight: 500, style: "normal" },
        { name: "JetBrains Mono", data: monoBold, weight: 700, style: "normal" },
      ],
      headers: { "Cache-Control": IMAGE_CACHE },
    },
  );
}
