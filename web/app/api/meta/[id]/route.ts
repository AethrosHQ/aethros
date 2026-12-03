import { NextResponse } from "next/server";
import { shadeAttributes } from "@/lib/metadata";
import { formatHype, parseId, readShade } from "@/lib/shade";

export const runtime = "nodejs";
export const revalidate = 60;

const LORE = [
  "A Shade of a liquidated trader, still biting the obol meant for Charon, bound to a wallet it can never spend from.",
  "Once a trader, now a wanderer of the Asphodel meadows, rising toward the Aether with its last fortune.",
  "It remembers every candle. The obol in its teeth pays for a ferry that never comes.",
];

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: raw } = await params;
  const id = parseId(raw);
  const notFound = () => NextResponse.json({ error: "Shade not found" }, { status: 404 });
  if (id === null) return notFound();

  let shade;
  try {
    shade = await readShade(id);
  } catch {
    return NextResponse.json({ error: "Chain unavailable" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
  if (!shade) return notFound();

  const origin = process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin;
  const value = formatHype(shade.value);
  const attributes = shadeAttributes({ ...shade, value });

  return NextResponse.json(
    {
      name: `Shade #${id}`,
      description:
        `${LORE[Number(id % BigInt(LORE.length))]} Holds ${value} HYPE in its locked wallet.` +
        `\n\nPFP (1024 px, no frame): ${origin}/api/pfp/${id}`,
      image: `${origin}/api/card/${id}`,
      attributes,
    },
    { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } },
  );
}
