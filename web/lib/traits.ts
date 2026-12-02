import manifest from "./manifest.json";

export type Traits = {
  background: number;
  body: number;
  outfit: number;
  head: number;
  eyes: number;
  mouth: number;
  item: number;
  aura: number;
};

const counts = manifest.counts as Record<string, number>;
const rules = manifest.rules;

/** Byte k of a 32-byte seed (byte 0 is the most significant). */
function byteAt(seed: `0x${string}`, k: number): number {
  return parseInt(seed.slice(2 + k * 2, 4 + k * 2), 16);
}

/**
 * Derives layer indices from the on-chain seed and tier. Indices only; the
 * layer names and artwork come from the manifest.
 */
export function traitsFromSeed(seed: `0x${string}`, tier: number): Traits {
  const b = (k: number) => byteAt(seed, k);
  let body = b(1) % counts.body;
  if (body === rules.goldBody.index && tier < rules.goldBody.minTier) {
    body = rules.goldBody.fallbackIndex;
  }
  const b5 = b(5);
  const mouth = b5 < 128 ? rules.obol.index : 1 + (b5 % (counts.mouth - 1));
  return {
    background: b(0) % counts.background,
    body,
    outfit: b(2) % counts.outfit,
    head: b(3) % counts.head,
    eyes: b(4) % counts.eyes,
    mouth,
    item: b(6) % counts.item,
    aura: tier,
  };
}
