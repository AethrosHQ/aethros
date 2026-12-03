import sharp from "sharp";
import { composeArt } from "@/lib/art-server";
import { PROCESSION_SHADES } from "@/lib/samples";
import { traitsFromSeed } from "@/lib/traits";

export const runtime = "nodejs";
export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return PROCESSION_SHADES.map((_, i) => ({ i: String(i) }));
}

/** A curated preview Shade (lib/samples.ts) as a 512 px WebP, rendered once at build time. */
export async function GET(_req: Request, { params }: { params: Promise<{ i: string }> }) {
  const { i } = await params;
  const sample = PROCESSION_SHADES[Number(i)];
  if (!/^\d+$/.test(i) || !sample) return Response.json({ error: "Sample not found" }, { status: 404 });
  const png = await composeArt(traitsFromSeed(sample.seed, sample.tier), 1024);
  const webp = await sharp(png).resize(512, 512, { kernel: "lanczos3" }).webp({ quality: 82 }).toBuffer();
  return new Response(new Uint8Array(webp), {
    headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
