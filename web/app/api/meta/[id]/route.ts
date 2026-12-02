import { NextResponse } from "next/server";
import { formatHype, layerNames, layerOrder, parseId, readShade } from "@/lib/shade";

export const runtime = "nodejs";
export const revalidate = 60;

const LORE = [
  "A Shade of the Elysian Fields, bound to a wallet it can never spend from.",
  "Once a trader, now a wanderer of the Asphodel meadows, still carrying its last fortune.",
  "It remembers every candle. The obol on its tongue pays for a ferry that never comes.",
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
  const attributes: Array<Record<string, unknown>> = [{ trait_type: "Tier", value: shade.tierName }];
  for (const layer of layerOrder) {
    const idx = shade.traits[layer as keyof typeof shade.traits];
    const name = layerNames[layer][idx];
    if (layer === "aura" && name === "None") continue;
    attributes.push({ trait_type: layer[0].toUpperCase() + layer.slice(1), value: name });
  }
  attributes.push({ trait_type: "Value (HYPE)", display_type: "number", value: Number(value) });
  attributes.push({ trait_type: "Harvested", display_type: "number", value: shade.harvests });

  return NextResponse.json(
    {
      name: `Shade #${id}`,
      description: `${LORE[Number(id % BigInt(LORE.length))]} Holds ${value} HYPE in its locked wallet.`,
      image: `${origin}/api/card/${id}`,
      attributes,
    },
    { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } },
  );
}
