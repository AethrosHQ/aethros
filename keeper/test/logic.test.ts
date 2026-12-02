import { describe, expect, it } from "vitest";
import {
  halveChunk,
  isQuietHarvestError,
  isRangeLimitError,
  shouldHarvest,
  shouldPoke,
  shouldReveal,
} from "../src/logic";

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

describe("scan chunk helpers", () => {
  it("halves down to the floor", () => {
    expect(halveChunk(5000n)).toBe(2500n);
    expect(halveChunk(150n)).toBe(100n);
    expect(halveChunk(100n)).toBe(100n);
  });
  it("recognises range-limit errors", () => {
    expect(isRangeLimitError("query exceeds max block range 1000")).toBe(true);
    expect(isRangeLimitError("Log response size exceeded")).toBe(true);
    expect(isRangeLimitError("connection refused")).toBe(false);
  });
});

describe("isQuietHarvestError", () => {
  it("only matches the two expected pool reverts", () => {
    expect(isQuietHarvestError('reverted with the following reason: TooSoon()')).toBe(true);
    expect(isQuietHarvestError("Error: NothingToHarvest()")).toBe(true);
    expect(isQuietHarvestError("insufficient funds for gas")).toBe(false);
    expect(isQuietHarvestError("TooSoonish network fault")).toBe(false);
  });
});
