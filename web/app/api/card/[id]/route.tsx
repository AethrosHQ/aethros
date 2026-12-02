import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import manifest from "@/lib/manifest.json";
import { formatHype, layerOrder, parseId, readShade, type ShadeData } from "@/lib/shade";

export const runtime = "nodejs";
export const revalidate = 60;

const root = process.cwd();
const W = 600;
const H = 840;
const SCALE = 10;

const TIER_STYLE = [
  { frame: "linear-gradient(160deg, #aab4c2, #5b6678 55%, #8794a6)", accent: "#aab4c2" }, // Common: slate
  { frame: "linear-gradient(160deg, #5eead4, #0f766e 55%, #2dd4bf)", accent: "#5eead4" }, // Rare: teal
  { frame: "linear-gradient(160deg, #c4b5fd, #6d28d9 55%, #8b5cf6)", accent: "#c4b5fd" }, // Epic: violet
  { frame: "linear-gradient(160deg, #fde68a, #b7791f 55%, #f0b429)", accent: "#f6d36b" }, // Legendary: gold
  { frame: "linear-gradient(160deg, #ffffff, #7fefff 50%, #e6ffff)", accent: "#bff8ff" }, // Mythic: aether
];

const cache = new Map<string, Promise<Buffer>>();
const read = (rel: string) => {
  let p = cache.get(rel);
  if (!p) {
    p = readFile(path.join(root, rel));
    cache.set(rel, p);
  }
  return p;
};

const fontFile = (weight: 400 | 700) => `node_modules/@fontsource/cinzel/files/cinzel-latin-${weight}-normal.woff`;
const dataUri = (mime: string, buf: Buffer) => `data:${mime};base64,${buf.toString("base64")}`;

async function artPng(shade: ShadeData): Promise<Buffer> {
  const inputs = await Promise.all(
    layerOrder.map((layer) => read(`public/layers/${layer}/${shade.traits[layer as keyof typeof shade.traits]}.png`)),
  );
  const size = manifest.size;
  const flat = await sharp(inputs[0])
    .ensureAlpha()
    .composite(inputs.slice(1).map((input) => ({ input, blend: "over" as const })))
    .png()
    .toBuffer();
  return sharp(flat)
    .resize(size * SCALE, size * SCALE, { kernel: "nearest" })
    .png()
    .toBuffer();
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
    return Response.json({ error: "Chain unavailable" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
  if (!shade) return notFound();

  let art: Buffer, regular: Buffer, bold: Buffer, logo: Buffer, wordmark: Buffer;
  try {
    [art, regular, bold, logo, wordmark] = await Promise.all([
      artPng(shade),
      read(fontFile(400)),
      read(fontFile(700)),
      read("public/brand/logo.svg"),
      read("public/brand/wordmark.svg"),
    ]);
  } catch {
    cache.clear();
    return Response.json({ error: "Card rendering failed" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
  const style = TIER_STYLE[Math.min(shade.tier, TIER_STYLE.length - 1)];
  const accent = style.accent;

  return new ImageResponse(
    (
      <div
        style={{
          width: W,
          height: H,
          display: "flex",
          padding: 14,
          background: style.frame,
          fontFamily: "Cinzel",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            width: "100%",
            height: "100%",
            borderRadius: 20,
            background: "linear-gradient(180deg, #121222, #07070f)",
            padding: "24px 26px",
            color: "#f1ead8",
          }}
        >
          <div style={{ display: "flex", width: "100%", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ fontSize: 40, fontWeight: 700, lineHeight: 1.1 }}>{`Shade #${shade.id}`}</div>
              <div style={{ fontSize: 22, letterSpacing: 4, color: accent, marginTop: 4 }}>
                {shade.tierName.toUpperCase()}
              </div>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={dataUri("image/svg+xml", logo)} width={56} height={56} alt="" />
          </div>

          <div style={{ display: "flex", marginTop: 18, padding: 4, borderRadius: 6, background: accent }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={dataUri("image/png", art)}
              width={480}
              height={480}
              alt=""
              style={{ imageRendering: "pixelated", borderRadius: 3 }}
            />
          </div>

          <div style={{ display: "flex", alignItems: "center", marginTop: 22 }}>
            <svg width="30" height="30" viewBox="0 0 30 30" style={{ marginRight: 12 }}>
              <path d="M15 2 L28 15 L15 28 L2 15 Z" fill={accent} />
              <path d="M15 9 L21 15 L15 21 L9 15 Z" fill="#07070f" />
            </svg>
            <div style={{ fontSize: 38, fontWeight: 700 }}>{`${formatHype(shade.value)} HYPE`}</div>
          </div>
          <div style={{ fontSize: 22, marginTop: 6, color: "#b9b3a2" }}>{`Harvested ${shade.harvests}×`}</div>

          <div style={{ display: "flex", flex: 1 }} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={dataUri("image/svg+xml", wordmark)} width={176} height={24} alt="AETHROS" />
        </div>
      </div>
    ),
    {
      width: W,
      height: H,
      fonts: [
        { name: "Cinzel", data: regular, weight: 400, style: "normal" },
        { name: "Cinzel", data: bold, weight: 700, style: "normal" },
      ],
      headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" },
    },
  );
}
