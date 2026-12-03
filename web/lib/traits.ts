import manifest from "./manifest.json";

/** One layer index per manifest layer, in manifest order. */
export type Traits = {
  background: number;
  aura: number;
  shroud: number;
  eyes: number;
  obol: number;
  head: number;
  neck: number;
  item: number;
};

export type Layer = keyof Traits;
type Accessory = "head" | "neck" | "item";

const counts = manifest.counts as Record<Layer, number>;
const rules = manifest.rules as {
  background: { aetherIndex: number; aetherMinTier: number; fallbackIndex: number };
  shroud: { gildedIndex: number; gildedMinTier: number; fallbackIndex: number };
  noneIndex: Record<Accessory, number>;
  itemNoneWeightBps: number;
  accessoryCap: { layers: Accessory[]; max: number; dropOrder: Accessory[] };
};

/** Byte k of a 32-byte seed (byte 0 is the most significant). */
function byteAt(seed: `0x${string}`, k: number): number {
  return parseInt(seed.slice(2 + k * 2, 4 + k * 2), 16);
}

/**
 * The visible-trait cap (manifest.rules.accessoryCap), shared with art/preview.mjs: at most
 * `max` accessories are shown; extra ones become None, first in `dropOrder`.
 */
export function applyAccessoryCap(t: Traits): Traits {
  const cap = rules.accessoryCap;
  const out = { ...t };
  let shown = cap.layers.filter((n) => out[n] !== rules.noneIndex[n]).length;
  for (const n of cap.dropOrder) {
    if (shown <= cap.max) break;
    if (out[n] !== rules.noneIndex[n]) {
      out[n] = rules.noneIndex[n];
      shown--;
    }
  }
  return out;
}

/**
 * Derives layer indices from the on-chain seed and tier. Every count and rule comes from the
 * art manifest; the layer names and artwork too.
 *
 *   background  b0 % count; Aether only at tier >= aetherMinTier, where it is forced
 *   shroud      b1 % count; Gilded below gildedMinTier falls back
 *   eyes        b2 % count
 *   aura, obol  the tier
 *   head        b3 % count
 *   neck        b4 % count
 *   item        None if (b5 * 256 + b6) % 10000 < itemNoneWeightBps, else 1 + b7 % (count - 1)
 *
 * then the accessory cap.
 */
export function traitsFromSeed(seed: `0x${string}`, tier: number): Traits {
  const b = (k: number) => byteAt(seed, k);
  const bg = rules.background;
  let background = b(0) % counts.background;
  if (tier >= bg.aetherMinTier) background = bg.aetherIndex;
  else if (background === bg.aetherIndex) background = bg.fallbackIndex;

  const sh = rules.shroud;
  let shroud = b(1) % counts.shroud;
  if (shroud === sh.gildedIndex && tier < sh.gildedMinTier) shroud = sh.fallbackIndex;

  const itemRoll = (b(5) * 256 + b(6)) % 10_000;
  const item = itemRoll < rules.itemNoneWeightBps ? rules.noneIndex.item : 1 + (b(7) % (counts.item - 1));

  return applyAccessoryCap({
    background,
    aura: tier,
    shroud,
    eyes: b(2) % counts.eyes,
    obol: tier,
    head: b(3) % counts.head,
    neck: b(4) % counts.neck,
    item,
  });
}
