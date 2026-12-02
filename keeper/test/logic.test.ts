import { describe, expect, it } from "vitest";
import {
  halveChunk,
  isQuietHarvestError,
  isRangeLimitError,
  shouldHarvest,
  shouldPoke,
  shouldReveal,
  orderReveals,
  parseLogChunk,
  isLowBalance,
  LOW_BALANCE_WEI,
  resolveStartBlock,
  nextScanRange,
  MAX_SCAN_CHUNKS_PER_TICK,
  withGasBuffer,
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
  it("only matches the expected pool reverts", () => {
    expect(isQuietHarvestError("EnforcedPause()")).toBe(true);
    expect(isQuietHarvestError('reverted with the following reason: TooSoon()')).toBe(true);
    expect(isQuietHarvestError("Error: NothingToHarvest()")).toBe(true);
    expect(isQuietHarvestError("insufficient funds for gas")).toBe(false);
    expect(isQuietHarvestError("TooSoonish network fault")).toBe(false);
  });
});

describe("orderReveals", () => {
  it("keeps only revealable commits, soonest deadline first, expired last", () => {
    const blk = 1000n;
    const items = [
      { id: 1n, target: 990n }, // deadline 1246
      { id: 2n, target: 760n }, // deadline 1016 (most urgent)
      { id: 3n, target: 1000n }, // not yet revealable (wait)
      { id: 4n, target: 700n }, // expired (deadline 956)
      { id: 5n, target: 800n }, // deadline 1056
      { id: 6n, target: 600n }, // expired earlier: still ordered by deadline within the expired group
    ];
    expect(orderReveals(items, blk).map((x) => x.id)).toEqual([2n, 5n, 1n, 6n, 4n]);
  });
  it("breaks ties by id", () => {
    const items = [
      { id: 9n, target: 900n },
      { id: 3n, target: 900n },
    ];
    expect(orderReveals(items, 950n).map((x) => x.id)).toEqual([3n, 9n]);
  });
  it("treats target + 256 as still in the hash window", () => {
    const items = [
      { id: 1n, target: 744n }, // deadline exactly 1000
      { id: 2n, target: 743n }, // expired by one block
    ];
    expect(orderReveals(items, 1000n).map((x) => x.id)).toEqual([1n, 2n]);
  });
});

describe("parseLogChunk", () => {
  it("defaults to 5000", () => {
    expect(parseLogChunk(undefined)).toBe(5000n);
    expect(parseLogChunk("")).toBe(5000n);
  });
  it("accepts integers of at least 100", () => {
    expect(parseLogChunk("100")).toBe(100n);
    expect(parseLogChunk(" 2000 ")).toBe(2000n);
  });
  it("rejects anything else", () => {
    for (const bad of ["99", "0", "-500", "1e4", "12.5", "abc", "1000blocks"]) {
      expect(() => parseLogChunk(bad)).toThrow(/LOG_CHUNK/);
    }
  });
});

describe("isLowBalance", () => {
  it("warns below 0.05 HYPE", () => {
    expect(isLowBalance(49_999_999_999_999_999n)).toBe(true);
    expect(isLowBalance(50_000_000_000_000_000n)).toBe(false);
    expect(LOW_BALANCE_WEI).toBe(50_000_000_000_000_000n);
  });
});

describe("resolveStartBlock", () => {
  it("prefers START_BLOCK, else starts at the current head", () => {
    expect(resolveStartBlock("123", 10_000_000n)).toBe(123n);
    expect(resolveStartBlock(undefined, 10_000_000n)).toBe(10_000_000n);
    expect(resolveStartBlock("  ", 42n)).toBe(42n);
  });
  it("rejects a malformed START_BLOCK", () => {
    expect(() => resolveStartBlock("12a", 1n)).toThrow(/START_BLOCK/);
  });
});

describe("nextScanRange", () => {
  it("returns the next chunk and clamps it to the head", () => {
    expect(nextScanRange(99n, 10_000n, 5000n, 0)).toEqual({ from: 100n, to: 5099n });
    expect(nextScanRange(9_999n, 10_050n, 5000n, 0)).toEqual({ from: 10_000n, to: 10_050n });
  });
  it("is null once caught up", () => {
    expect(nextScanRange(500n, 500n, 100n, 0)).toBeNull();
    expect(nextScanRange(501n, 500n, 100n, 0)).toBeNull();
  });
  it("stops after the per-tick chunk cap", () => {
    expect(MAX_SCAN_CHUNKS_PER_TICK).toBe(4);
    let scanned = 0n;
    let chunks = 0;
    for (let r = nextScanRange(scanned, 1_000_000n, 100n, chunks); r; r = nextScanRange(scanned, 1_000_000n, 100n, chunks)) {
      scanned = r.to;
      chunks++;
    }
    expect(chunks).toBe(4);
    expect(scanned).toBe(400n);
    expect(nextScanRange(scanned, 1_000_000n, 100n, 3)).not.toBeNull();
    expect(nextScanRange(scanned, 1_000_000n, 100n, 2, 2)).toBeNull();
  });
});

describe("withGasBuffer", () => {
  it("adds 25% headroom, rounded up", () => {
    expect(withGasBuffer(100_000n)).toBe(125_000n);
    expect(withGasBuffer(3n)).toBe(4n);
  });
});
