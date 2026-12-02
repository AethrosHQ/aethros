// Composites sample Shades from the built layers into a preview sheet.
//
//   node art/preview.mjs                 -> art/preview.png (24 seeded Shades, x8)
//   node art/preview.mjs out.png 6 12 [seed] [cols] -> 6 Shades at x12 into out.png
//   node art/preview.mjs --sheet out.png [scale] [layer] -> every variant (of one layer) on a base Shade
//
// Combinations follow the trait rules used by the web app: aura index equals
// the tier, and the Gold body (index 3) only appears for tier >= 3.

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ART_DIR = dirname(fileURLToPath(import.meta.url));
const LAYER_DIR = join(ART_DIR, "..", "web", "public", "layers");
const manifest = JSON.parse(readFileSync(join(ART_DIR, "manifest.json"), "utf8"));
const S = manifest.size;
const BG = [7, 11, 24, 255]; // palette n0

const cache = new Map();
async function layer(name, i) {
  const key = `${name}/${i}`;
  if (!cache.has(key)) {
    const { data } = await sharp(join(LAYER_DIR, name, `${i}.png`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    cache.set(key, data);
  }
  return cache.get(key);
}

/** Integer source-over of src onto dst (both S*S RGBA). */
function over(dst, src) {
  for (let p = 0; p < dst.length; p += 4) {
    const a = src[p + 3];
    if (a === 0) continue;
    const da = dst[p + 3];
    const oa = a + Math.round((da * (255 - a)) / 255);
    for (let k = 0; k < 3; k++) {
      dst[p + k] = Math.round((src[p + k] * a + (dst[p + k] * da * (255 - a)) / 255) / oa);
    }
    dst[p + 3] = oa;
  }
}

async function compose(traits) {
  const out = new Uint8Array(S * S * 4);
  for (const name of manifest.order) {
    if (traits[name] == null) continue;
    over(out, await layer(name, traits[name]));
  }
  return out;
}

/** mulberry32: small seeded PRNG so the preview is reproducible. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomTraits(rand, tier) {
  const pick = (n) => Math.floor(rand() * n);
  const bodies = tier >= 3 ? [0, 1, 2, 3, 4] : [0, 1, 2, 4];
  return {
    background: pick(manifest.counts.background),
    aura: tier,
    body: bodies[pick(bodies.length)],
    outfit: pick(manifest.counts.outfit),
    eyes: pick(manifest.counts.eyes),
    mouth: pick(manifest.counts.mouth),
    head: pick(manifest.counts.head),
    item: pick(manifest.counts.item),
  };
}

/** Lays tiles (S*S RGBA) out on a grid, scaled up with nearest neighbour. */
async function sheet(tiles, cols, scale, file) {
  const gap = 2 * scale;
  const rows = Math.ceil(tiles.length / cols);
  const tw = S * scale;
  const W = cols * tw + (cols + 1) * gap;
  const H = rows * tw + (rows + 1) * gap;
  const img = new Uint8Array(W * H * 4);
  for (let p = 0; p < img.length; p += 4) img.set(BG, p);
  tiles.forEach((tile, n) => {
    if (!tile) return;
    const ox = gap + (n % cols) * (tw + gap);
    const oy = gap + Math.floor(n / cols) * (tw + gap);
    for (let y = 0; y < tw; y++) {
      for (let x = 0; x < tw; x++) {
        const s = (Math.floor(y / scale) * S + Math.floor(x / scale)) * 4;
        const d = ((oy + y) * W + ox + x) * 4;
        const a = tile[s + 3];
        // transparent tile pixels show a dim checker so empty layers are visible
        if (a === 0) {
          const c = ((x >> 3) + (y >> 3)) & 1 ? 22 : 16;
          img.set([c, c, c + 8, 255], d);
        } else {
          img.set([tile[s], tile[s + 1], tile[s + 2], 255], d);
        }
      }
    }
  });
  await sharp(Buffer.from(img), { raw: { width: W, height: H, channels: 4 } })
    .png({ compressionLevel: 9, adaptiveFiltering: false })
    .toFile(file);
  return { W, H };
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === "--sheet") {
    const file = resolve(args[1] ?? join(ART_DIR, "layers-sheet.png"));
    const scale = Number(args[2] ?? 6);
    const only = args[3];
    const base = { background: 1, aura: 0, body: 0, outfit: 0, eyes: 0, mouth: 0, head: null, item: null };
    const tiles = [];
    const cols = only ? 3 : 6;
    for (const name of manifest.order) {
      if (only && name !== only) continue;
      for (let i = 0; i < manifest.counts[name]; i++) {
        const t = { ...base, [name]: i };
        if (name === "aura") t.background = 0;
        tiles.push(await compose(t));
      }
      while (tiles.length % cols) tiles.push(null);
    }
    const { W, H } = await sheet(tiles, cols, scale, file);
    console.log(`wrote ${file} (${W}x${H})`);
    return;
  }

  const file = resolve(args[0] ?? join(ART_DIR, "preview.png"));
  const count = Number(args[1] ?? 24);
  const scale = Number(args[2] ?? 8);
  const seed = Number(args[3] ?? 0x5ade);
  const rand = rng(seed);
  // one of every tier per row of five, the rest of the traits seeded-random
  const tiles = [];
  for (let n = 0; n < count; n++) {
    const tier = n % 5 === 4 ? 4 : n % 5;
    tiles.push(await compose(randomTraits(rand, tier)));
  }
  const cols = Number(args[4] ?? (count >= 24 ? 6 : Math.min(count, 6)));
  const { W, H } = await sheet(tiles, cols, scale, file);
  console.log(`wrote ${file} (${W}x${H}, ${count} Shades, seed ${seed})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
