// Server-only helpers shared by the card and PFP routes: cached asset reads and the layer
// composite. Imported from route handlers only (it reads files from disk and uses sharp).
import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import manifest from "./manifest.json";
import type { Layer, Traits } from "./traits";

const root = process.cwd();
const files = new Map<string, Promise<Buffer>>();

/** Reads a file under the web root once per server instance. A failed read is not cached. */
export function readAsset(rel: string): Promise<Buffer> {
  let p = files.get(rel);
  if (!p) {
    p = readFile(path.join(root, rel));
    p.catch(() => files.delete(rel));
    files.set(rel, p);
  }
  return p;
}

/**
 * Composites the given layers (default: all) in manifest order at the master size (1024), then
 * resizes if asked. Without the background the result keeps its transparency.
 */
export async function composeArt(
  traits: Traits,
  size: number = manifest.size,
  layers: readonly Layer[] = manifest.order as Layer[],
): Promise<Buffer> {
  const order = (manifest.order as Layer[]).filter((l) => layers.includes(l));
  const inputs = await Promise.all(order.map((layer) => readAsset(`public/layers/${layer}/${traits[layer]}.png`)));
  const flat = await sharp(inputs[0])
    .ensureAlpha()
    .composite(inputs.slice(1).map((input) => ({ input, blend: "over" as const })))
    .png()
    .toBuffer();
  if (size === manifest.size) return flat;
  return sharp(flat).resize(size, size, { kernel: "lanczos3" }).png().toBuffer();
}

/** Every layer except the background: the Shade with its aura and traits, on transparency. */
export const FIGURE_LAYERS = (manifest.order as Layer[]).filter((l) => l !== "background");

export const IMAGE_CACHE = "public, s-maxage=60, stale-while-revalidate=300";
export const NO_STORE = { "Cache-Control": "no-store" };
