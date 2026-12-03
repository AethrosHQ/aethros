// Composites sample Shades from the built layers.
//
//   node art/preview.mjs
//       -> art/preview.png          6x4 grid of seeded Shades, 256 px tiles, every tier
//       -> art/preview-avatars.png  24 Shades at 64 px with a circular avatar crop
//   node art/preview.mjs --single out.png 0,1,0,0,1,0,0,0 [size]
//       -> one Shade (indices in manifest order) at `size` px (default 1024)
//   node art/preview.mjs --sheet out.png <layer> [size]
//       -> every variant of one layer on a plain base Shade
//
// Combinations follow the manifest rules: aura and obol index equal the tier,
// the Aether background only appears for Mythic, the Gilded shroud only for
// tier >= 3, the held item is None about 40% of the time, and the accessory
// cap (manifest.rules.accessoryCap) keeps at most two of head / neck / item.

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ART_DIR = dirname(fileURLToPath(import.meta.url));
const LAYER_DIR = join(ART_DIR, "..", "web", "public", "layers");
const manifest = JSON.parse(readFileSync(join(ART_DIR, "manifest.json"), "utf8"));
const { order, counts, rules } = manifest;
const SHEET_BG = { r: 11, g: 16, b: 32, alpha: 1 }; // ink

const layerPath = (name, i) => join(LAYER_DIR, name, `${i}.png`);

/** Full-size composite of one trait set (indices keyed by layer name). */
async function compose(traits, size = manifest.size) {
  const [first, ...rest] = order.filter((n) => traits[n] != null);
  const base = sharp(layerPath(first, traits[first]));
  const buf = await base
    .composite(rest.map((n) => ({ input: layerPath(n, traits[n]) })))
    .png()
    .toBuffer();
  return size === manifest.size ? buf : sharp(buf).resize(size, size, { kernel: "lanczos3" }).png().toBuffer();
}

/** mulberry32: small seeded PRNG so the previews are reproducible. */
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

/** One seeded trait set for a tier, applying the manifest rules. */
function traitsFor(rand, tier) {
  const pick = (n) => Math.floor(rand() * n);
  const bgRule = rules.background;
  let background;
  if (tier >= bgRule.aetherMinTier && rand() < 0.6) background = bgRule.aetherIndex;
  else {
    // rare scenes are drawn less often than flat fields
    background = rand() < 0.2 ? bgRule.rareSceneIndices[pick(bgRule.rareSceneIndices.length)] : pick(6);
  }
  const sh = rules.shroud;
  let shroud = pick(counts.shroud);
  if (tier >= sh.gildedMinTier && rand() < 0.35) shroud = sh.gildedIndex;
  if (shroud === sh.gildedIndex && tier < sh.gildedMinTier) shroud = sh.fallbackIndex;
  const optional = (layer, noneBps) =>
    rand() * 10000 < noneBps ? rules.noneIndex[layer] : 1 + pick(counts[layer] - 1);
  const t = {
    background,
    aura: tier,
    shroud,
    eyes: pick(counts.eyes),
    obol: tier,
    head: optional("head", 2500),
    neck: optional("neck", 3500),
    item: optional("item", rules.itemNoneWeightBps),
  };
  return applyAccessoryCap(t);
}

/**
 * The visible-trait cap from manifest.rules.accessoryCap: at most `max` of the
 * accessory layers are set; extra ones become None in `dropOrder`. The web app
 * applies the same rule to chain-derived traits.
 */
function applyAccessoryCap(t) {
  const cap = rules.accessoryCap;
  let shown = cap.layers.filter((n) => t[n] !== rules.noneIndex[n]).length;
  for (const n of cap.dropOrder) {
    if (shown <= cap.max) break;
    if (t[n] !== rules.noneIndex[n]) {
      t[n] = rules.noneIndex[n];
      shown--;
    }
  }
  return t;
}

async function grid(tiles, cols, tile, gap, file, circle = false) {
  const rows = Math.ceil(tiles.length / cols);
  const W = cols * tile + (cols + 1) * gap;
  const H = rows * tile + (rows + 1) * gap;
  const mask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${tile}" height="${tile}"><circle cx="${tile / 2}" cy="${tile / 2}" r="${tile / 2}" fill="#fff"/></svg>`,
  );
  const inputs = [];
  for (let n = 0; n < tiles.length; n++) {
    let input = tiles[n];
    if (circle) input = await sharp(input).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
    inputs.push({ input, left: gap + (n % cols) * (tile + gap), top: gap + Math.floor(n / cols) * (tile + gap) });
  }
  await sharp({ create: { width: W, height: H, channels: 4, background: SHEET_BG } })
    .composite(inputs)
    .png({ compressionLevel: 9, adaptiveFiltering: false })
    .toFile(file);
  return `${W}x${H}`;
}

async function main() {
  const args = process.argv.slice(2);

  if (args[0] === "--single") {
    const file = resolve(args[1]);
    const idx = args[2].split(",").map((v) => (v === "" || v === "-" ? null : Number(v)));
    const traits = Object.fromEntries(order.map((n, i) => [n, idx[i] ?? null]));
    for (const n of ["head", "neck", "item"]) if (traits[n] === 0) traits[n] = null;
    if (traits.aura === 0) traits.aura = null;
    await sharp(await compose(traits, Number(args[3] ?? manifest.size))).toFile(file);
    console.log(`wrote ${file}`);
    return;
  }

  if (args[0] === "--sheet") {
    const file = resolve(args[1]);
    const layer = args[2];
    const size = Number(args[3] ?? 256);
    const base = { background: 0, aura: null, shroud: 0, eyes: 0, obol: 3, head: null, neck: null, item: null };
    const tiles = [];
    for (let i = 0; i < counts[layer]; i++) {
      const t = { ...base, [layer]: i };
      for (const n of ["head", "neck", "item", "aura"]) if (t[n] === 0) t[n] = null;
      tiles.push(await compose(t, size));
    }
    console.log(`wrote ${file} (${await grid(tiles, Math.min(6, tiles.length), size, 8, file)})`);
    return;
  }

  const seed = Number(args[0] ?? 0x5ade);
  const rand = rng(seed);
  // tiers cycle so every row shows the full ladder at least once
  const tiers = [0, 1, 2, 3, 4, 0, 1, 0, 2, 3, 1, 4, 0, 2, 1, 4, 3, 0, 1, 2, 0, 3, 4, 1];
  // eyes step through every variant so the sheet shows the whole range
  const sets = tiers.map((t, n) => ({ ...traitsFor(rand, t), eyes: (n * 7) % counts.eyes }));

  const big = [];
  const small = [];
  for (const t of sets) {
    const full = await compose(t);
    big.push(await sharp(full).resize(256, 256, { kernel: "lanczos3" }).png().toBuffer());
    small.push(await sharp(full).resize(64, 64, { kernel: "lanczos3" }).png().toBuffer());
  }
  const out = join(ART_DIR, "preview.png");
  console.log(`wrote ${out} (${await grid(big, 6, 256, 12, out)}, seed ${seed})`);
  const outA = join(ART_DIR, "preview-avatars.png");
  console.log(`wrote ${outA} (${await grid(small, 6, 64, 16, outA, true)})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
