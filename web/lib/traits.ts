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
  background: {
    aetherIndex: number;
    aetherMinTier: number;
    rareScenes: Array<{ index: number; bps: number }>;
    flatIndices: number[];
  };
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

/** Background index: rare scenes by a bps roll, else a flat field; Aether exactly at Mythic. */
export function backgroundFor(b0: number, b8: number, tier: number): number {
  const bg = rules.background;
  if (tier >= bg.aetherMinTier) return bg.aetherIndex;
  const roll = ((b0 << 8) | b8) % 10_000;
  let edge = 0;
  for (const scene of bg.rareScenes) {
    edge += scene.bps;
    if (roll < edge) return scene.index;
  }
  return bg.flatIndices[b0 % bg.flatIndices.length];
}

/**
 * Derives layer indices from the on-chain seed and tier. Every count and rule comes from the
 * art manifest; the layer names and artwork too. This is a port of art/derive.mjs, the shared
 * derivation the preview uses; test/traits.test.ts checks that both agree.
 *
 *   background  roll = ((b0 << 8) | b8) % 10000 against rareScenes (cumulative bps), else
 *               flatIndices[b0 % length]; Aether forced at tier >= aetherMinTier and only there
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
  const sh = rules.shroud;
  let shroud = b(1) % counts.shroud;
  if (shroud === sh.gildedIndex && tier < sh.gildedMinTier) shroud = sh.fallbackIndex;

  const itemRoll = (b(5) * 256 + b(6)) % 10_000;
  const item = itemRoll < rules.itemNoneWeightBps ? rules.noneIndex.item : 1 + (b(7) % (counts.item - 1));

  return applyAccessoryCap({
    background: backgroundFor(b(0), b(8), tier),
    aura: tier,
    shroud,
    eyes: b(2) % counts.eyes,
    obol: tier,
    head: b(3) % counts.head,
    neck: b(4) % counts.neck,
    item,
  });
}
