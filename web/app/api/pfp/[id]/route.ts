import { composeArt, NO_STORE } from "@/lib/art-server";
import manifest from "@/lib/manifest.json";
import { parseId, readShade, type ShadeData } from "@/lib/shade";

export const runtime = "nodejs";
export const revalidate = 60;

/** The Shade alone at 1024x1024: the composited layers, no frame and no text. */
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

  let png: Buffer;
  try {
    png = await composeArt(shade.traits, manifest.size);
  } catch {
    return Response.json({ error: "Image rendering failed" }, { status: 500, headers: NO_STORE });
  }
  return new Response(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Content-Disposition": `inline; filename="shade-${id.toString().padStart(4, "0")}.png"`,
      // The art is fixed by the seed and tier, so a minted id always renders the same image.
      "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
    },
  });
}
