import { describe, expect, it } from "vitest";
import { ContractFunctionExecutionError, ContractFunctionRevertedError, encodeErrorResult, HttpRequestError, parseEther } from "viem";
import { harvestPoolAbi } from "../lib/abi";
import { friendlyError, revertName } from "../lib/errors";
import { formatCountdown, formatHype, formatHypeFixed, percent, shortAddress } from "../lib/format";
import { DEFAULT_PRICE_WEI } from "../lib/protocol";
import { bountyPreview, harvestTiming } from "../lib/harvest";
import {
  advanceCursor,
  advanceRecent,
  halveChunk,
  isRangeLimitError,
  isRateLimitError,
  resolveStartBlock,
  scanLogs,
  scanLogsBackward,
  uniqueIds,
} from "../lib/logs";
import { clampCount, revealPhase, settleTargets, summonBlock, type UrnState } from "../lib/summon";
import { ascendPayout, tierAvailability, tierValue, TIERS } from "../lib/tiers";

describe("formatHype", () => {
  it("formats without float loss", () => {
    expect(formatHype(0n)).toBe("0");
    expect(formatHype(parseEther("1"))).toBe("1");
    expect(formatHype(parseEther("0.85"))).toBe("0.85");
    expect(formatHype(123456789012345678901234567n)).toBe("123456789.0123");
    expect(formatHype(1n)).toBe("0");
    expect(formatHype(1n, 18)).toBe("0.000000000000000001");
  });
  it("rounds toward zero", () => {
    expect(formatHype(parseEther("0.99999"))).toBe("0.9999");
    expect(formatHype(-parseEther("1.5"))).toBe("-1.5");
  });
  it("groups thousands only on request", () => {
    expect(formatHype(parseEther("1234567.5"))).toBe("1234567.5");
    expect(formatHype(parseEther("1234567.5"), 2, true)).toBe("1,234,567.5");
  });
});

describe("formatHypeFixed", () => {
  it("keeps at least two decimals and at most four", () => {
    expect(formatHypeFixed(0n)).toBe("0.00");
    expect(formatHypeFixed(parseEther("0.8"))).toBe("0.80");
    expect(formatHypeFixed(parseEther("8"))).toBe("8.00");
    expect(formatHypeFixed(parseEther("2.45126"))).toBe("2.4512");
    expect(formatHypeFixed(parseEther("1.5"), 0)).toBe("1.5");
  });
});

describe("misc format", () => {
  it("countdown", () => {
    expect(formatCountdown(0)).toBe("00:00:00");
    expect(formatCountdown(86_399)).toBe("23:59:59");
    expect(formatCountdown(-5)).toBe("00:00:00");
    expect(formatCountdown(3661.9)).toBe("01:01:01");
  });
  it("percent and address", () => {
    expect(percent(5n, 333n)).toBeCloseTo(1.5015, 3);
    expect(percent(1, 0)).toBe(0);
    expect(percent(500, 333)).toBe(100);
    expect(shortAddress("0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266")).toBe("0xf39F…2266");
  });
});

describe("tiers", () => {
  it("odds sum to 100% and EV is 0.85x", () => {
    expect(TIERS.reduce((a, t) => a + t.oddsBps, 0)).toBe(10_000);
    const ev = TIERS.reduce((a, t) => a + t.oddsBps * t.multBps, 0) / 10_000 / 10_000;
    expect(ev).toBeCloseTo(0.85, 10);
  });
  it("tier values match the Urn", () => {
    const price = DEFAULT_PRICE_WEI;
    expect(price).toBe(parseEther("0.25"));
    expect(TIERS.map((t) => tierValue(price, t.id))).toEqual(
      ["0.125", "0.2", "0.375", "0.75", "2"].map((v) => parseEther(v)),
    );
  });
  it("availability follows currentMaxTier", () => {
    expect(tierAvailability(2).map((t) => t.available)).toEqual([true, true, true, false, false]);
    expect(tierAvailability(4).every((t) => t.available)).toBe(true);
    expect(tierAvailability(0).map((t) => t.available)).toEqual([true, false, false, false, false]);
    expect(tierAvailability(undefined).some((t) => t.available)).toBe(false);
  });
  it("ascend pays 95% with the fee floored", () => {
    expect(ascendPayout(parseEther("1"))).toBe(parseEther("0.95"));
    expect(ascendPayout(19n)).toBe(19n); // fee floors to 0
    expect(ascendPayout(20n)).toBe(19n);
  });
});

describe("harvest", () => {
  it("bounty is 1% capped at 0.1 HYPE", () => {
    expect(bountyPreview(parseEther("5"))).toBe(parseEther("0.05"));
    expect(bountyPreview(parseEther("50"))).toBe(parseEther("0.1"));
    expect(bountyPreview(0n)).toBe(0n);
  });
  it("timing uses chain time", () => {
    expect(harvestTiming(0n, 1_000)).toEqual({ ready: true, remaining: 0, nextAt: null });
    expect(harvestTiming(1_000n, 1_000)).toEqual({ ready: false, remaining: 86_400, nextAt: 87_400 });
    expect(harvestTiming(1_000n, 87_400).ready).toBe(true);
    expect(harvestTiming(1_000n, 99_999)).toEqual({ ready: true, remaining: 0, nextAt: 87_400 });
  });
});

describe("log scanning", () => {
  const noSleep = { sleep: async () => {} };

  it("chunks an inclusive range", async () => {
    const calls: Array<[bigint, bigint]> = [];
    const out = await scanLogs(async (a, b) => (calls.push([a, b]), [a]), 0n, 12_000n, { chunk: 5000n });
    expect(calls).toEqual([
      [0n, 4999n],
      [5000n, 9999n],
      [10_000n, 12_000n],
    ]);
    expect(out).toEqual([0n, 5000n, 10_000n]);
  });

  it("halves the chunk on range errors and keeps progress", async () => {
    const calls: Array<[bigint, bigint]> = [];
    await scanLogs(
      async (a, b) => {
        calls.push([a, b]);
        if (b - a + 1n > 2000n) throw new Error("block range exceeds limit");
        return [];
      },
      100n,
      5000n,
      { chunk: 5000n },
    );
    expect(calls[0]).toEqual([100n, 5000n]);
    expect(calls[1]).toEqual([100n, 2599n]);
    expect(calls[2]).toEqual([100n, 1349n]);
    expect(calls.at(-1)![1]).toBe(5000n);
  });

  it("backs off on rate limits without shrinking the range", async () => {
    const calls: Array<[bigint, bigint]> = [];
    const sleeps: number[] = [];
    let fails = 2;
    const out = await scanLogs(
      async (a, b) => {
        calls.push([a, b]);
        if (fails-- > 0) throw new HttpRequestError({ url: "http://rpc", status: 429, details: "Too Many Requests" });
        return [a];
      },
      0n,
      999n,
      { chunk: 1000n, backoffMs: 100, sleep: async (ms) => void sleeps.push(ms) },
    );
    expect(out).toEqual([0n]);
    expect(calls).toEqual([
      [0n, 999n],
      [0n, 999n],
      [0n, 999n],
    ]);
    expect(sleeps).toEqual([100, 200]);
  });

  it("gives up after the rate-limit retries", async () => {
    await expect(
      scanLogs(async () => Promise.reject(new Error("rate limit exceeded")), 0n, 10n, { retries: 2, ...noSleep }),
    ).rejects.toThrow("rate limit");
  });

  it("rethrows other errors and stops at the floor", async () => {
    await expect(scanLogs(async () => Promise.reject(new Error("fetch failed")), 0n, 10n, noSleep)).rejects.toThrow("fetch failed");
    await expect(
      scanLogs(async () => Promise.reject(new Error("range too large")), 0n, 1000n, { chunk: 200n, floor: 100n, ...noSleep }),
    ).rejects.toThrow("range too large");
    expect(halveChunk(150n)).toBe(100n);
  });

  it("classifies range errors but never rate limits", () => {
    expect(isRangeLimitError(new Error("query returned more than 10000 results"))).toBe(true);
    expect(isRangeLimitError(new Error("eth_getLogs block range is too large, max 5000"))).toBe(true);
    expect(isRangeLimitError(new Error("connection refused"))).toBe(false);
    expect(isRangeLimitError(new Error("429 Too Many Requests"))).toBe(false);
    expect(isRangeLimitError(new Error("rate limit exceeded"))).toBe(false);
    expect(isRangeLimitError(new HttpRequestError({ url: "http://rpc", status: 429 }))).toBe(false);
    expect(isRateLimitError(new HttpRequestError({ url: "http://rpc", status: 429 }))).toBe(true);
    expect(isRateLimitError(new Error("Your app has exceeded its compute units per second capacity"))).toBe(true);
    expect(isRateLimitError(new Error("block range too large"))).toBe(false);
  });

  it("resolves the start block: env, then deploy block, then 0", () => {
    expect(resolveStartBlock(undefined, undefined)).toBe(0n);
    expect(resolveStartBlock("", 15_698_669)).toBe(15_698_669n);
    expect(resolveStartBlock("15698000", 15_698_669)).toBe(15_698_000n);
    expect(resolveStartBlock("abc", undefined)).toBe(0n);
    expect(uniqueIds([3n, 1n, 3n])).toEqual([3n, 1n]);
  });

  it("advances a cursor incrementally", async () => {
    const calls: Array<[bigint, bigint]> = [];
    const fetch = async (a: bigint, b: bigint) => (calls.push([a, b]), [`${a}-${b}`]);
    let c = await advanceCursor(undefined, 100n, 10_099n, fetch, { chunk: 5000n });
    expect(c.scannedTo).toBe(10_099n);
    expect(calls).toEqual([
      [100n, 5099n],
      [5100n, 10_099n],
    ]);
    calls.length = 0;
    c = await advanceCursor(c, 100n, 10_105n, fetch);
    expect(calls).toEqual([[10_100n, 10_105n]]); // only the new blocks
    expect(c.items).toEqual(["100-5099", "5100-10099", "10100-10105"]);
    calls.length = 0;
    expect(await advanceCursor(c, 100n, 10_105n, fetch)).toBe(c); // nothing new: no calls
    expect(calls).toEqual([]);
    // Start beyond the head (nothing deployed yet): empty cursor that begins at start next time.
    const empty = await advanceCursor<string>(undefined, 500n, 400n, fetch);
    expect(empty).toEqual({ scannedTo: 499n, items: [] });
  });

  it("keeps the old cursor when a scan fails", async () => {
    const c = { scannedTo: 50n, items: ["a"] };
    await expect(advanceCursor(c, 0n, 60n, async () => Promise.reject(new Error("fetch failed")), noSleep)).rejects.toThrow();
    expect(c).toEqual({ scannedTo: 50n, items: ["a"] });
  });

  it("scans backward for the most recent logs, then forward", async () => {
    // One log every 1000 blocks from 0 to 20000.
    const logsIn = (a: bigint, b: bigint) => {
      const out: bigint[] = [];
      for (let x = ((a + 999n) / 1000n) * 1000n; x <= b; x += 1000n) out.push(x);
      return out;
    };
    const calls: Array<[bigint, bigint]> = [];
    const fetch = async (a: bigint, b: bigint) => (calls.push([a, b]), logsIn(a, b));
    expect(await scanLogsBackward(fetch, 0n, 20_000n, 3, { chunk: 2000n })).toEqual([17_000n, 18_000n, 19_000n, 20_000n]);
    expect(calls).toEqual([
      [18_001n, 20_000n],
      [16_001n, 18_000n],
    ]);
    calls.length = 0;
    let c = await advanceRecent(undefined, 0n, 20_000n, 3, fetch, { chunk: 2000n });
    expect(c.items).toEqual([18_000n, 19_000n, 20_000n]);
    expect(calls).toEqual([
      [18_001n, 20_000n],
      [16_001n, 18_000n],
    ]);
    calls.length = 0;
    c = await advanceRecent(c, 0n, 22_500n, 3, fetch, { chunk: 2000n });
    expect(calls).toEqual([
      [20_001n, 22_000n],
      [22_001n, 22_500n],
    ]);
    expect(c.items).toEqual([20_000n, 21_000n, 22_000n]);
    // Reaching the start block stops the backward walk even with fewer logs.
    expect(await scanLogsBackward(fetch, 15_500n, 17_500n, 10, { chunk: 1000n })).toEqual([16_000n, 17_000n]);
  });
});

describe("summon", () => {
  const urn: UrnState = { price: DEFAULT_PRICE_WEI, waveCap: 333, reserved: 10n, maxPerTx: 5, paused: false, closed: false };
  const ok = { connected: true, rightChain: true };
  it("blocks in priority order", () => {
    expect(summonBlock(urn, 2, ok)).toBeNull();
    expect(summonBlock({ ...urn, closed: true, paused: true }, 1, ok)).toEqual({ kind: "closed" });
    expect(summonBlock({ ...urn, paused: true }, 1, ok)).toEqual({ kind: "paused" });
    expect(summonBlock({ ...urn, reserved: 333n }, 1, ok)).toEqual({ kind: "soldOut" });
    expect(summonBlock({ ...urn, reserved: 331n }, 3, ok)).toEqual({ kind: "waveRoom", left: 2 });
    expect(summonBlock(urn, 1, { connected: false, rightChain: false })).toEqual({ kind: "disconnected" });
    expect(summonBlock(urn, 1, { connected: true, rightChain: false })).toEqual({ kind: "wrongChain" });
  });
  it("clamps counts", () => {
    expect(clampCount(0, 5)).toBe(1);
    expect(clampCount(9, 5)).toBe(5);
    expect(clampCount(3, 0)).toBe(1);
  });
  it("reveal phase", () => {
    expect(revealPhase(false, null, 50_000)).toBe("waiting-block");
    expect(revealPhase(false, 40_000, 50_000)).toBe("waiting-keeper");
    expect(revealPhase(false, 30_000, 50_000)).toBe("fallback");
    expect(revealPhase(true, null, 0)).toBe("revealed");
  });
  it("settle targets", () => {
    const shades = [
      { id: 1n, pending: 0n },
      { id: 2n, pending: 5n },
      { id: 3n, pending: 7n },
    ];
    expect(settleTargets(shades, new Set())).toEqual([2n, 3n]);
    expect(settleTargets(shades, new Set([1n, 3n]))).toEqual([3n]);
  });
});

describe("friendly errors", () => {
  it("decodes custom errors", () => {
    const data = encodeErrorResult({ abi: harvestPoolAbi, errorName: "TooSoon" });
    const revert = new ContractFunctionRevertedError({ abi: harvestPoolAbi, data, functionName: "harvest" });
    const err = new ContractFunctionExecutionError(revert, { abi: harvestPoolAbi, functionName: "harvest", args: [] });
    expect(revertName(err)).toBe("TooSoon");
    expect(friendlyError(err)).toMatch(/once every 24 hours/);
    expect(friendlyError(new Error("User rejected the request."))).toBe("Request rejected in your wallet.");
  });
});
