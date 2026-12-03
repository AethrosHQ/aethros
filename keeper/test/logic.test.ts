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
  computeFeeSplit,
  parseFeeConfig,
  parseClaimConfig,
  shouldClaim,
  isNotRecipientError,
  DEFAULT_MONTRA_MIN_CLAIM_WEI,
  feeSplitDue,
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

describe("computeFeeSplit", () => {
  const buf = 20_000_000_000_000_000n; // 0.02
  const min = 100_000_000_000_000_000n; // 0.1
  it("skips at or below the buffer", () => {
    expect(computeFeeSplit(0n, buf, min, 5000)).toBeNull();
    expect(computeFeeSplit(buf - 1n, buf, min, 5000)).toBeNull();
    expect(computeFeeSplit(buf, buf, min, 5000)).toBeNull();
  });
  it("skips just below buffer + min and splits exactly at it", () => {
    expect(computeFeeSplit(buf + min - 1n, buf, min, 5000)).toBeNull();
    expect(computeFeeSplit(buf + min, buf, min, 5000)).toEqual({ toPool: min / 2n, toOwner: min / 2n });
  });
  it("splits above buffer + min", () => {
    const r = computeFeeSplit(1_020_000_000_000_000_000n, buf, min, 5000);
    expect(r).toEqual({ toPool: 500_000_000_000_000_000n, toOwner: 500_000_000_000_000_000n });
  });
  it("handles 0, 5000 and 10000 bps", () => {
    const bal = 1_020_000_000_000_000_000n;
    expect(computeFeeSplit(bal, buf, min, 0)).toEqual({ toPool: 0n, toOwner: 1_000_000_000_000_000_000n });
    expect(computeFeeSplit(bal, buf, min, 10000)).toEqual({ toPool: 1_000_000_000_000_000_000n, toOwner: 0n });
  });
  it("gives the owner the odd-wei remainder and never loses a wei", () => {
    const bal = buf + 1_000_000_000_000_000_001n;
    const r = computeFeeSplit(bal, buf, min, 5000)!;
    expect(r.toPool).toBe(500_000_000_000_000_000n);
    expect(r.toOwner).toBe(500_000_000_000_000_001n);
    for (const bps of [1, 3333, 5000, 9999]) {
      const x = computeFeeSplit(buf + 123_456_789_012_345_679n + min, buf, min, bps)!;
      expect(x.toPool + x.toOwner).toBe(123_456_789_012_345_679n + min);
    }
  });
});

describe("parseFeeConfig", () => {
  const A = "0x1111111111111111111111111111111111111111" as const;
  const KEEPER = "0x2222222222222222222222222222222222222222" as const;
  const POOL = "0x3333333333333333333333333333333333333333" as const;
  const OWNER = "0x4444444444444444444444444444444444444444";
  const ctx = { feeWalletAddress: A, keeperAddress: KEEPER, poolAddress: POOL };
  const base = { FEE_WALLET_PK: "0xabc", FEE_OWNER_ADDRESS: OWNER };
  it("is off without FEE_WALLET_PK", () => {
    expect(parseFeeConfig({}, { ...ctx, feeWalletAddress: null })).toBeNull();
  });
  it("applies defaults", () => {
    expect(parseFeeConfig(base, ctx)).toEqual({
      feeWallet: A,
      owner: OWNER,
      poolBps: 5000,
      minSplitWei: 100_000_000_000_000_000n,
      gasBufferWei: 20_000_000_000_000_000n,
      intervalSec: 86400,
    });
  });
  it("requires a valid owner address that is not the pool", () => {
    expect(() => parseFeeConfig({ FEE_WALLET_PK: "0xabc" }, ctx)).toThrow(/FEE_OWNER_ADDRESS is required/);
    expect(() => parseFeeConfig({ ...base, FEE_OWNER_ADDRESS: "0x123" }, ctx)).toThrow(/valid address/);
    expect(() => parseFeeConfig({ ...base, FEE_OWNER_ADDRESS: POOL.toUpperCase().replace("0X", "0x") }, ctx)).toThrow(/HarvestPool/);
  });
  it("rejects the keeper wallet as fee wallet", () => {
    expect(() => parseFeeConfig(base, { ...ctx, feeWalletAddress: KEEPER })).toThrow(/different wallet/);
  });
  it("validates bps range", () => {
    expect(parseFeeConfig({ ...base, FEE_POOL_BPS: "0" }, ctx)!.poolBps).toBe(0);
    expect(parseFeeConfig({ ...base, FEE_POOL_BPS: "10000" }, ctx)!.poolBps).toBe(10000);
    for (const bad of ["10001", "-1", "5.5", "abc"]) {
      expect(() => parseFeeConfig({ ...base, FEE_POOL_BPS: bad }, ctx)).toThrow(/FEE_POOL_BPS/);
    }
  });
  it("rejects non-integer amounts", () => {
    expect(() => parseFeeConfig({ ...base, FEE_MIN_SPLIT_WEI: "0.1" }, ctx)).toThrow(/FEE_MIN_SPLIT_WEI/);
  });
});

describe("feeSplitDue", () => {
  it("is due at once, then only after the interval", () => {
    expect(feeSplitDue(0, 1000, 86400)).toBe(true);
    expect(feeSplitDue(1000, 1000 + 86_399_999, 86400)).toBe(false);
    expect(feeSplitDue(1000, 1000 + 86_400_000, 86400)).toBe(true);
  });
});

describe("shouldClaim", () => {
  it("claims at or above the minimum, never zero", () => {
    expect(shouldClaim(49_999_999_999_999_999n, 50_000_000_000_000_000n)).toBe(false);
    expect(shouldClaim(50_000_000_000_000_000n, 50_000_000_000_000_000n)).toBe(true);
    expect(shouldClaim(0n, 0n)).toBe(false);
  });
});

describe("isNotRecipientError", () => {
  it("matches the selector and the name", () => {
    expect(isNotRecipientError("reverted with 0x586d3357")).toBe(true);
    expect(isNotRecipientError("NotRecipient()")).toBe(true);
    expect(isNotRecipientError("out of gas")).toBe(false);
  });
});

describe("parseClaimConfig", () => {
  const token = "0xc593daf34c42424a998245175e84aeb07f23e5a7";
  it("is off without the token or without the fee share", () => {
    expect(parseClaimConfig({}, true)).toBeNull();
    expect(parseClaimConfig({ MONTRA_TOKEN: token }, false)).toBeNull();
  });
  it("uses the default minimum", () => {
    expect(parseClaimConfig({ MONTRA_TOKEN: token }, true)).toEqual({ token, minClaimWei: DEFAULT_MONTRA_MIN_CLAIM_WEI });
    expect(DEFAULT_MONTRA_MIN_CLAIM_WEI).toBe(50_000_000_000_000_000n);
  });
  it("parses an override and rejects bad values", () => {
    expect(parseClaimConfig({ MONTRA_TOKEN: token, MONTRA_MIN_CLAIM_WEI: "1" }, true)!.minClaimWei).toBe(1n);
    expect(() => parseClaimConfig({ MONTRA_TOKEN: "0x123" }, true)).toThrow(/MONTRA_TOKEN/);
    expect(() => parseClaimConfig({ MONTRA_TOKEN: token, MONTRA_MIN_CLAIM_WEI: "0.05" }, true)).toThrow(/MONTRA_MIN_CLAIM_WEI/);
  });
});
