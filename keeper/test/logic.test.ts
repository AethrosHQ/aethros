import { describe, expect, it } from "vitest";
import { shouldHarvest, shouldPoke, shouldReveal } from "../src/logic";

describe("shouldReveal", () => {
  const target = 1000n;
  it("waits until the target block has passed", () => {
    expect(shouldReveal(target, target)).toBe("wait");
    expect(shouldReveal(target, target - 5n)).toBe("wait");
  });
  it("reveals from target+1 through target+256", () => {
    expect(shouldReveal(target, target + 1n)).toBe("reveal");
    expect(shouldReveal(target, target + 256n)).toBe("reveal");
  });
  it("flags expiry from target+257", () => {
    expect(shouldReveal(target, target + 257n)).toBe("expired-reveal");
  });
});

describe("shouldPoke", () => {
  it("needs pending commits and more than 10s without a block", () => {
    expect(shouldPoke(1, 9999)).toBe(false);
    expect(shouldPoke(1, 10000)).toBe(false);
    expect(shouldPoke(1, 10001)).toBe(true);
    expect(shouldPoke(0, 60000)).toBe(false);
  });
});

describe("shouldHarvest", () => {
  it("is always due when never harvested", () => {
    expect(shouldHarvest(0n, 5n)).toBe(true);
  });
  it("is due at exactly 24h", () => {
    const last = 1_700_000_000n;
    expect(shouldHarvest(last, last + 86399n)).toBe(false);
    expect(shouldHarvest(last, last + 86400n)).toBe(true);
  });
});
