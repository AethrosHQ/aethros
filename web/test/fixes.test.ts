import { describe, expect, it } from "vitest";
import { ContractFunctionExecutionError, ContractFunctionRevertedError, encodeErrorResult, HttpRequestError } from "viem";
import { shadeNftAbi, summoningUrnAbi } from "../lib/abi";
import { friendlyError } from "../lib/errors";
import { ownerSlot } from "../lib/stats";
import { assertNotAnvilInHostedBuild } from "../next.config.mjs";
import {
  commitStatus,
  evLabel,
  expectedValueBps,
  parseStoredPending,
  serializePending,
} from "../lib/summon";

const revert = (abi: typeof shadeNftAbi | typeof summoningUrnAbi, errorName: string, args: readonly unknown[] = [], functionName = "ownerOf") =>
  new ContractFunctionExecutionError(
    new ContractFunctionRevertedError({
      abi: abi as never,
      data: encodeErrorResult({ abi: abi as never, errorName, args } as never),
      functionName,
    }),
    { abi: abi as never, functionName, args: [] },
  );

describe("expected value by tier cap", () => {
  it("is 0.85x with every tier open", () => {
    expect(expectedValueBps(4)).toBe(8500);
    expect(evLabel(expectedValueBps(4))).toBe("0.85×");
  });
  it("drops as the cap lowers: capped rolls pay the cap tier", () => {
    // cap 3: Mythic rolls (1%) pay Legendary 3x instead of 8x.
    expect(expectedValueBps(3)).toBe(8000);
    // cap 2: Epic, Legendary and Mythic (15%) all pay Epic 1.5x.
    expect(expectedValueBps(2)).toBe(7250);
    // cap 1: Epic and above (15%) pay Rare 0.8x.
    expect(expectedValueBps(1)).toBe(6200);
    // cap 0: everything is Common 0.5x.
    expect(expectedValueBps(0)).toBe(5000);
    expect(evLabel(7250)).toBe("0.725×");
  });
});

describe("commit status", () => {
  it("waits until the target has passed, then is ready until target + 256", () => {
    expect(commitStatus(false, 100n, 100n)).toBe("waiting");
    expect(commitStatus(false, 100n, 101n)).toBe("ready");
    expect(commitStatus(false, 100n, 356n)).toBe("ready");
    expect(commitStatus(false, 100n, 357n)).toBe("expired");
    expect(commitStatus(true, 100n, 101n)).toBe("revealed");
    expect(commitStatus(false, 100n, null)).toBe("waiting");
  });
});

describe("pending summon storage", () => {
  it("round-trips a submitted transaction before its receipt", () => {
    const hash = `0x${"ab".repeat(32)}` as const;
    const raw = serializePending({ kind: "tx", hash, count: 3, maxTier: 2 });
    expect(parseStoredPending(raw)).toEqual({ kind: "tx", hash, count: 3, maxTier: 2 });
  });
  it("round-trips a confirmed commit", () => {
    const c = { kind: "commit" as const, id: 7n, target: 123n, count: 2, maxTier: 4, fromBlock: 120n };
    expect(parseStoredPending(serializePending(c))).toEqual(c);
  });
  it("reads the older commit-only format", () => {
    const old = JSON.stringify({ id: "5", target: "99", count: 1, maxTier: 1, fromBlock: "90" });
    expect(parseStoredPending(old)).toEqual({ kind: "commit", id: 5n, target: 99n, count: 1, maxTier: 1, fromBlock: 90n });
  });
  it("ignores junk", () => {
    expect(parseStoredPending(null)).toBeNull();
    expect(parseStoredPending("{")).toBeNull();
    expect(parseStoredPending(JSON.stringify({ kind: "tx", hash: "nope" }))).toBeNull();
  });
});

describe("ownerOf sweep", () => {
  it("counts only a nonexistent-token revert as burned", () => {
    expect(ownerSlot({ status: "success", result: "0x00000000000000000000000000000000000000aa" })).toEqual({
      kind: "live",
      owner: "0x00000000000000000000000000000000000000aa",
    });
    expect(
      ownerSlot({ status: "failure", error: revert(shadeNftAbi, "ERC721NonexistentToken", [5n]) }),
    ).toEqual({ kind: "burned" });
  });
  it("throws on any other failure instead of treating the Shade as burned", () => {
    const rpc = new HttpRequestError({ url: "https://rpc.example", status: 502 });
    expect(() => ownerSlot({ status: "failure", error: rpc })).toThrow();
    expect(() => ownerSlot({ status: "failure", error: new Error("out of gas") })).toThrow();
  });
});

describe("friendly errors for the tier floor", () => {
  it("explains a dropped tier cap", () => {
    const e = revert(summoningUrnAbi, "MaxTierBelowMinimum", [1, 3], "commit");
    expect(friendlyError(e)).toMatch(/tier/i);
    expect(friendlyError(e)).not.toMatch(/MaxTierBelowMinimum/);
  });
});

describe("hosted build guard", () => {
  it("refuses an anvil build on Vercel or CI", () => {
    expect(() => assertNotAnvilInHostedBuild({ NEXT_PUBLIC_NETWORK: "anvil", VERCEL: "1" })).toThrow(/anvil/);
    expect(() => assertNotAnvilInHostedBuild({ NEXT_PUBLIC_NETWORK: "anvil", CI: "true" })).toThrow(/anvil/);
  });
  it("allows local anvil builds and hosted elysium builds", () => {
    expect(() => assertNotAnvilInHostedBuild({ NEXT_PUBLIC_NETWORK: "anvil" })).not.toThrow();
    expect(() => assertNotAnvilInHostedBuild({ NEXT_PUBLIC_NETWORK: "anvil", CI: "false" })).not.toThrow();
    expect(() => assertNotAnvilInHostedBuild({ NEXT_PUBLIC_NETWORK: "elysium", VERCEL: "1", CI: "1" })).not.toThrow();
    expect(() => assertNotAnvilInHostedBuild({ VERCEL: "1" })).not.toThrow();
  });
});
