import { describe, expect, it } from "vitest";
import { applyAccessoryCap, traitsFromSeed, type Traits } from "../lib/traits";
import manifest from "../lib/manifest.json";

const counts = manifest.counts as Record<string, number>;
const rules = manifest.rules;

const seedOf = (bytes: number[]): `0x${string}` =>
  `0x${bytes.map((b) => b.toString(16).padStart(2, "0")).join("")}`.padEnd(66, "0") as `0x${string}`;

const randomSeed = (n: number): `0x${string}` => {
  let x = n * 2654435761 + 12345;
  const out: number[] = [];
  for (let i = 0; i < 32; i++) {
    x = (x * 1103515245 + 12345) & 0x7fffffff;
    out.push((x >> 8) & 0xff);
  }
  return seedOf(out);
};

/** Seed bytes b0..b7; b5,b6 = 0xFFFF gives an item roll of 65535 % 10000 = 5535 (an item). */
const ITEM = [0xff, 0xff];
const NO_ITEM = [0, 0];

describe("traitsFromSeed", () => {
  it("is deterministic", () => {
    const s = randomSeed(7);
    expect(traitsFromSeed(s, 2)).toEqual(traitsFromSeed(s, 2));
  });

  it("returns one index per manifest layer, within the counts", () => {
    for (let n = 0; n < 500; n++) {
      for (let tier = 0; tier < 5; tier++) {
        const t = traitsFromSeed(randomSeed(n), tier);
        expect(Object.keys(t).sort()).toEqual([...manifest.order].sort());
        for (const [layer, idx] of Object.entries(t)) {
          expect(Number.isInteger(idx)).toBe(true);
          expect(idx).toBeGreaterThanOrEqual(0);
          expect(idx).toBeLessThan(counts[layer]);
        }
      }
    }
  });

  it("maps seed bytes (byte 0 most significant) to layers", () => {
    // b0..b7 = 13, 11, 14, 15, 0, 0xff, 0xff, 17: neck None so the cap does not apply
    const s = seedOf([13, 11, 14, 15, 0, ...ITEM, 17]);
    expect(traitsFromSeed(s, 1)).toEqual({
      background: 13 % counts.background,
      aura: 1,
      shroud: 11 % counts.shroud,
      eyes: 14 % counts.eyes,
      obol: 1,
      head: 15 % counts.head,
      neck: 0,
      item: 1 + (17 % (counts.item - 1)),
    });
  });

  it("ignores bytes past b7", () => {
    const a = seedOf([1, 2, 3, 4, 5, 6, 7, 8]);
    const b = `${a.slice(0, 18)}${"ab".repeat(24)}` as `0x${string}`;
    expect(traitsFromSeed(b, 2)).toEqual(traitsFromSeed(a, 2));
  });

  it("sets aura and obol equal to the tier", () => {
    for (let tier = 0; tier < 5; tier++) {
      const t = traitsFromSeed(randomSeed(tier), tier);
      expect(t.aura).toBe(tier);
      expect(t.obol).toBe(tier);
    }
  });

  describe("background", () => {
    const { aetherIndex, aetherMinTier, fallbackIndex } = rules.background;

    it("falls back from Aether below the minimum tier", () => {
      const s = seedOf([aetherIndex]);
      for (let tier = 0; tier < aetherMinTier; tier++) expect(traitsFromSeed(s, tier).background).toBe(fallbackIndex);
      // b0 = count + aetherIndex wraps to Aether too
      expect(traitsFromSeed(seedOf([counts.background + aetherIndex]), aetherMinTier - 1).background).toBe(fallbackIndex);
    });

    it("forces Aether at and above the minimum tier", () => {
      for (const b0 of [0, 1, 5, 7, aetherIndex, 255]) {
        expect(traitsFromSeed(seedOf([b0]), aetherMinTier).background).toBe(aetherIndex);
      }
    });

    it("keeps other backgrounds below the minimum tier", () => {
      for (let b0 = 0; b0 < counts.background; b0++) {
        if (b0 === aetherIndex) continue;
        expect(traitsFromSeed(seedOf([b0]), aetherMinTier - 1).background).toBe(b0);
      }
      expect(traitsFromSeed(seedOf([255]), 0).background).toBe(255 % counts.background);
    });

    it("never gives Aether below the minimum tier", () => {
      for (let n = 0; n < 1000; n++) {
        for (let tier = 0; tier < aetherMinTier; tier++) {
          expect(traitsFromSeed(randomSeed(n), tier).background).not.toBe(aetherIndex);
        }
      }
    });
  });

  describe("shroud", () => {
    const { gildedIndex, gildedMinTier, fallbackIndex } = rules.shroud;

    it("falls back from Gilded below the minimum tier", () => {
      const s = seedOf([0, gildedIndex]);
      for (let tier = 0; tier < gildedMinTier; tier++) expect(traitsFromSeed(s, tier).shroud).toBe(fallbackIndex);
    });

    it("keeps Gilded at and above the minimum tier", () => {
      const s = seedOf([0, gildedIndex]);
      for (let tier = gildedMinTier; tier < 5; tier++) expect(traitsFromSeed(s, tier).shroud).toBe(gildedIndex);
      expect(traitsFromSeed(seedOf([0, counts.shroud + gildedIndex]), gildedMinTier).shroud).toBe(gildedIndex);
    });

    it("is not forced to Gilded at high tiers", () => {
      expect(traitsFromSeed(seedOf([0, 2]), 4).shroud).toBe(2);
    });
  });

  describe("item", () => {
    const none = rules.noneIndex.item;
    const bps = rules.itemNoneWeightBps;
    const roll = (r: number) => [(r >> 8) & 0xff, r & 0xff];

    it("is None when the roll is below the weight", () => {
      expect(traitsFromSeed(seedOf([0, 0, 0, 0, 0, ...roll(0), 3]), 0).item).toBe(none);
      expect(traitsFromSeed(seedOf([0, 0, 0, 0, 0, ...roll(bps - 1), 3]), 0).item).toBe(none);
    });

    it("is an item when the roll reaches the weight", () => {
      expect(traitsFromSeed(seedOf([0, 0, 0, 0, 0, ...roll(bps), 3]), 0).item).toBe(1 + (3 % (counts.item - 1)));
      expect(traitsFromSeed(seedOf([0, 0, 0, 0, 0, ...roll(9999), 0]), 0).item).toBe(1);
    });

    it("takes the roll modulo 10000", () => {
      // 10000 + (bps - 1) wraps below the weight; 10000 + bps does not
      expect(traitsFromSeed(seedOf([0, 0, 0, 0, 0, ...roll(10_000 + bps - 1), 3]), 0).item).toBe(none);
      expect(traitsFromSeed(seedOf([0, 0, 0, 0, 0, ...roll(10_000 + bps), 3]), 0).item).not.toBe(none);
    });

    it("never picks None from b7", () => {
      for (let b7 = 0; b7 < 256; b7++) {
        const item = traitsFromSeed(seedOf([0, 0, 0, 0, 0, ...ITEM, b7]), 0).item;
        expect(item).toBeGreaterThanOrEqual(1);
        expect(item).toBeLessThan(counts.item);
      }
      expect(traitsFromSeed(seedOf([0, 0, 0, 0, 0, ...ITEM, counts.item - 2]), 0).item).toBe(counts.item - 1);
      expect(traitsFromSeed(seedOf([0, 0, 0, 0, 0, ...ITEM, counts.item - 1]), 0).item).toBe(1);
    });

    it("is None about itemNoneWeightBps of the time", () => {
      let nones = 0;
      for (let r = 0; r < 65536; r++) if (traitsFromSeed(seedOf([0, 0, 0, 0, 0, ...roll(r)]), 0).item === none) nones++;
      expect(nones / 65536).toBeCloseTo(bps / 10_000, 1);
    });
  });

  describe("accessory cap", () => {
    it("drops the neck when head, neck and item are all set", () => {
      const t = traitsFromSeed(seedOf([0, 0, 0, 3, 4, ...ITEM, 2]), 0);
      expect(t.head).toBe(3);
      expect(t.neck).toBe(rules.noneIndex.neck);
      expect(t.item).toBe(3);
    });

    it("keeps two accessories", () => {
      expect(traitsFromSeed(seedOf([0, 0, 0, 3, 4, ...NO_ITEM]), 0)).toMatchObject({ head: 3, neck: 4, item: 0 });
      expect(traitsFromSeed(seedOf([0, 0, 0, 0, 4, ...ITEM, 2]), 0)).toMatchObject({ head: 0, neck: 4, item: 3 });
      expect(traitsFromSeed(seedOf([0, 0, 0, 3, 0, ...ITEM, 2]), 0)).toMatchObject({ head: 3, neck: 0, item: 3 });
    });

    it("applies regardless of tier and background", () => {
      for (let tier = 0; tier < 5; tier++) {
        for (const b0 of [0, 6, 7, 8]) {
          const t = traitsFromSeed(seedOf([b0, 0, 0, 1, 1, ...ITEM, 0]), tier);
          expect(t.neck).toBe(rules.noneIndex.neck);
        }
      }
    });

    it("never shows more than the cap", () => {
      const cap = rules.accessoryCap;
      for (let n = 0; n < 2000; n++) {
        const t = traitsFromSeed(randomSeed(n), n % 5);
        const shown = cap.layers.filter((l) => t[l as keyof Traits] !== rules.noneIndex[l as "head"]).length;
        expect(shown).toBeLessThanOrEqual(cap.max);
      }
    });

    it("follows the drop order from the manifest", () => {
      const all: Traits = { background: 0, aura: 0, shroud: 0, eyes: 0, obol: 0, head: 1, neck: 1, item: 1 };
      expect(applyAccessoryCap(all)).toEqual({ ...all, neck: 0 });
      expect(applyAccessoryCap({ ...all, neck: 0 })).toEqual({ ...all, neck: 0 });
      expect(all.neck).toBe(1); // input not mutated
    });
  });
});
