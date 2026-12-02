import { describe, expect, it } from "vitest";
import { traitsFromSeed } from "../lib/traits";
import manifest from "../lib/manifest.json";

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

describe("traitsFromSeed", () => {
  it("is deterministic", () => {
    const s = randomSeed(7);
    expect(traitsFromSeed(s, 2)).toEqual(traitsFromSeed(s, 2));
  });

  it("keeps every index within the manifest counts", () => {
    for (let n = 0; n < 500; n++) {
      for (let tier = 0; tier < 5; tier++) {
        const t = traitsFromSeed(randomSeed(n), tier);
        for (const [layer, idx] of Object.entries(t)) {
          const count = (manifest.counts as Record<string, number>)[layer];
          expect(idx).toBeGreaterThanOrEqual(0);
          expect(idx).toBeLessThan(count);
        }
      }
    }
  });

  it("never gives the gold body below tier 3", () => {
    for (let n = 0; n < 500; n++) {
      for (const tier of [0, 1, 2]) {
        expect(traitsFromSeed(randomSeed(n), tier).body).not.toBe(3);
      }
    }
    // byte 1 = 3 -> gold body when tier >= 3, rerolled to 0 below
    const s = seedOf([0, 3]);
    expect(traitsFromSeed(s, 2).body).toBe(0);
    expect(traitsFromSeed(s, 3).body).toBe(3);
    expect(traitsFromSeed(s, 4).body).toBe(3);
  });

  it("sets aura equal to tier", () => {
    for (let tier = 0; tier < 5; tier++) {
      expect(traitsFromSeed(randomSeed(tier), tier).aura).toBe(tier);
    }
  });

  it("maps seed bytes (byte 0 most significant) to layers", () => {
    const s = seedOf([13, 11, 14, 15, 9, 200, 17]);
    expect(traitsFromSeed(s, 4)).toEqual({
      background: 13 % 6,
      body: 11 % 5,
      outfit: 14 % 6,
      head: 15 % 6,
      eyes: 9 % 5,
      mouth: 1 + (200 % 4),
      item: 17 % 6,
      aura: 4,
    });
  });

  it("uses the obol coin when byte 5 < 128", () => {
    expect(traitsFromSeed(seedOf([0, 0, 0, 0, 0, 127]), 0).mouth).toBe(0);
    expect(traitsFromSeed(seedOf([0, 0, 0, 0, 0, 128]), 0).mouth).toBe(1);
  });
});
