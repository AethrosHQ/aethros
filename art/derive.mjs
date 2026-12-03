// The one trait derivation for AETHROS Shades: seed + tier -> layer indices.
//
//   import { traitsFromSeed } from "./derive.mjs";
//   traitsFromSeed("0x...64 hex chars", tier) -> { background, aura, shroud, eyes, obol, head, neck, item }
//
// Plain, deterministic ESM that reads every count and rule from manifest.json. preview.mjs uses
// it directly; web/lib/traits.ts is a TypeScript port that a parity test keeps identical.
// The seed is 32 bytes, byte 0 the most significant (bN below is byte N):
//
//   background  roll = ((b0 << 8) | b8) % 10000, walked through rules.background.rareScenes
//               (cumulative bps); otherwise flatIndices[b0 % flatIndices.length]. Then the
//               Aether rule: tier >= aetherMinTier is always aetherIndex, and nothing else is.
//   aura, obol  the tier
//   shroud      b1 % count; gildedIndex below gildedMinTier falls back to fallbackIndex
//   eyes        b2 % count
//   head        b3 % count
//   neck        b4 % count
//   item        None if ((b5 << 8) | b6) % 10000 < itemNoneWeightBps, else 1 + b7 % (count - 1)
//   cap         rules.accessoryCap: at most `max` of head / neck / item; extras become None,
//               first in `dropOrder`

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const manifest = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "manifest.json"), "utf8"));
const { counts, rules } = manifest;

/** Byte k of a 32-byte hex seed (byte 0 is the most significant). */
function byteAt(seed, k) {
  if (!/^0x[0-9a-fA-F]{64}$/.test(seed)) throw new Error(`seed must be 32 bytes of hex: ${seed}`);
  return parseInt(seed.slice(2 + k * 2, 4 + k * 2), 16);
}

/** Applies rules.accessoryCap to a trait set; returns a new object. */
export function applyAccessoryCap(t) {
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

/** Background index for a seed and tier (see the header). */
export function backgroundFor(b0, b8, tier) {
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

/** Layer indices for a Shade, from its on-chain seed and tier. */
export function traitsFromSeed(seed, tier) {
  const b = (k) => byteAt(seed, k);
  const sh = rules.shroud;
  let shroud = b(1) % counts.shroud;
  if (shroud === sh.gildedIndex && tier < sh.gildedMinTier) shroud = sh.fallbackIndex;
  const itemRoll = ((b(5) << 8) | b(6)) % 10_000;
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
