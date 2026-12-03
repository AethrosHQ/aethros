import { getAddress } from "viem";
import { describe, expect, it, vi } from "vitest";
import {
  computePoints,
  formatPoints,
  formatSpan,
  parseAddressParam,
  parseSnapshot,
  POINT_UNIT,
  POINTS_PER_DAY,
  projectPoints,
  rankHolders,
  shadesOf,
  type PointEvent,
} from "../lib/points";
import { TIERS } from "../lib/tiers";

// Route handlers are tested pre-launch, whatever NEXT_PUBLIC_NETWORK is set to.
vi.mock("@/lib/contracts", () => ({ tryDeployment: () => null }));

const ZERO = "0x0000000000000000000000000000000000000000";
const A = "0x00000000000000000000000000000000000000aa";
const B = "0x00000000000000000000000000000000000000bb";
const C = "0x00000000000000000000000000000000000000cc";
const DAY = 86_400n;
const T0 = 1_800_000_000n;

let seq = 0;
function ev(id: bigint, from: string, to: string, timestamp: bigint): PointEvent {
  seq += 1;
  return { id, from, to, timestamp, block: BigInt(seq), logIndex: 0 };
}
const mint = (id: bigint, to: string, t: bigint) => ev(id, ZERO, to, t);
const pts = (raw: bigint | undefined) => formatPoints(raw ?? 0n, false);

describe("points rules", () => {
  it("rates equal the harvest weights", () => {
    expect([...POINTS_PER_DAY]).toEqual(TIERS.map((t) => t.weight));
    expect([...POINTS_PER_DAY]).toEqual([1, 2, 4, 10, 30]);
  });

  it("a single holder earns its tier's weight over a full day", () => {
    for (const t of TIERS) {
      const r = computePoints([mint(1n, A, T0)], new Map([[1n, t.id]]), T0 + DAY);
      const h = r.get(A)!;
      expect(h.points).toBe(BigInt(t.weight) * DAY);
      expect(pts(h.points)).toBe(`${t.weight}.00`);
      expect(h.ratePerDay).toBe(t.weight);
      expect(h.perShade).toEqual([{ id: 1n, tier: t.id, heldFrom: T0, heldTo: null, points: BigInt(t.weight) * DAY }]);
    }
  });

  it("accrues per second", () => {
    const r = computePoints([mint(1n, A, T0)], new Map([[1n, 4]]), T0 + 1n);
    expect(r.get(A)!.points).toBe(30n);
  });

  it("splits a mid-day transfer between seller and buyer", () => {
    const events = [mint(1n, A, T0), ev(1n, A, B, T0 + DAY / 2n)];
    const r = computePoints(events, new Map([[1n, 2]]), T0 + DAY);
    expect(pts(r.get(A)!.points)).toBe("2.00");
    expect(pts(r.get(B)!.points)).toBe("2.00");
    expect(r.get(A)!.ratePerDay).toBe(0);
    expect(r.get(B)!.ratePerDay).toBe(4);
    expect(r.get(A)!.perShade[0].heldTo).toBe(T0 + DAY / 2n);
    expect(r.get(B)!.perShade[0].heldFrom).toBe(T0 + DAY / 2n);
  });

  it("stops accrual at Ascend and keeps what was earned", () => {
    const events = [mint(1n, A, T0), ev(1n, A, ZERO, T0 + DAY / 4n)];
    const r = computePoints(events, new Map([[1n, 3]]), T0 + 3n * DAY);
    expect(pts(r.get(A)!.points)).toBe("2.50");
    expect(r.get(A)!.ratePerDay).toBe(0);
    expect(r.has(ZERO)).toBe(false);
  });

  it("caps accrual at the snapshot", () => {
    const tiers = new Map([[1n, 4]]);
    // Snapshot passed: only the first half day counts, and nothing accrues any more.
    const closed = computePoints([mint(1n, A, T0)], tiers, T0 + DAY, T0 + DAY / 2n);
    expect(pts(closed.get(A)!.points)).toBe("15.00");
    expect(closed.get(A)!.ratePerDay).toBe(0);
    // Snapshot ahead: accrual runs to now.
    const open = computePoints([mint(1n, A, T0)], tiers, T0 + DAY, T0 + 2n * DAY);
    expect(pts(open.get(A)!.points)).toBe("30.00");
    expect(open.get(A)!.ratePerDay).toBe(30);
    // Minted after the snapshot: zero points and no place on the board.
    const late = computePoints([mint(1n, A, T0 + DAY)], tiers, T0 + 2n * DAY, T0 + DAY / 2n);
    expect(late.get(A)!.points).toBe(0n);
    expect(rankHolders(late)).toEqual([]);
    // A transfer after the snapshot moves nothing.
    const after = computePoints([mint(1n, A, T0), ev(1n, A, B, T0 + DAY)], tiers, T0 + 2n * DAY, T0 + DAY / 2n);
    expect(pts(after.get(A)!.points)).toBe("15.00");
    expect(after.get(B)!.points).toBe(0n);
  });

  it("moving a Shade between your own wallets creates no extra points", () => {
    const hours = (h: bigint) => (DAY / 24n) * h;
    const events = [
      mint(1n, A, T0),
      ev(1n, A, B, T0 + hours(3n)),
      ev(1n, B, A, T0 + hours(7n)),
      ev(1n, A, B, T0 + hours(7n)), // same block, twice
      ev(1n, B, B, T0 + hours(20n)), // transfer to self
    ];
    const r = computePoints(events, new Map([[1n, 3]]), T0 + DAY);
    const sum = r.get(A)!.points + r.get(B)!.points;
    expect(sum).toBe(DAY * 10n);
    expect(pts(sum)).toBe("10.00");
    expect(r.get(A)!.ratePerDay + r.get(B)!.ratePerDay).toBe(10);
  });

  it("sums several Shades per holder", () => {
    const events = [mint(1n, A, T0), mint(2n, A, T0), mint(3n, A, T0 + DAY / 2n)];
    const r = computePoints(events, new Map([[1n, 0], [2n, 4], [3n, 2]]), T0 + DAY);
    expect(pts(r.get(A)!.points)).toBe("33.00");
    expect(r.get(A)!.ratePerDay).toBe(35);
    expect(r.get(A)!.perShade).toHaveLength(3);
  });

  it("does not depend on the order events arrive in", () => {
    const events = [mint(1n, A, T0), ev(1n, A, B, T0 + DAY / 2n), ev(1n, B, C, T0 + DAY)];
    const tiers = new Map([[1n, 1]]);
    const now = T0 + 2n * DAY;
    expect(computePoints([...events].reverse(), tiers, now)).toEqual(computePoints(events, tiers, now));
  });

  it("orders the leaderboard by points, then address, deterministically", () => {
    const events = [mint(1n, C, T0), mint(2n, B, T0), mint(3n, A, T0), mint(4n, A, T0 + DAY)];
    const r = computePoints(events, new Map([[1n, 1], [2n, 1], [3n, 0], [4n, 0]]), T0 + DAY);
    const ranked = rankHolders(r);
    expect(ranked.map((x) => x.address)).toEqual([B, C, A]);
    expect(ranked[0]).toEqual({ address: B, points: 2n * DAY, ratePerDay: 2, shades: 1 });
    expect(ranked[2]).toEqual({ address: A, points: DAY, ratePerDay: 2, shades: 2 });
    // Same input in any order gives the same board.
    expect(rankHolders(computePoints([...events].reverse(), new Map([[1n, 1], [2n, 1], [3n, 0], [4n, 0]]), T0 + DAY))).toEqual(ranked);
  });

  it("lowercases addresses", () => {
    const r = computePoints([mint(1n, A.toUpperCase().replace("0X", "0x"), T0)], new Map([[1n, 0]]), T0 + DAY);
    expect([...r.keys()]).toEqual([A]);
  });
});

describe("shadesOf", () => {
  it("merges repeat holdings of one id and lists held Shades first", () => {
    const events = [mint(1n, A, T0), mint(2n, A, T0), ev(1n, A, B, T0 + DAY), ev(1n, B, A, T0 + 2n * DAY), ev(2n, A, C, T0 + DAY)];
    const r = computePoints(events, new Map([[1n, 0], [2n, 1]]), T0 + 3n * DAY);
    expect(shadesOf(r.get(A))).toEqual([
      { id: "1", tier: 0, points: "2.00", pointsRaw: (2n * DAY).toString(), heldSince: Number(T0 + 2n * DAY), held: true },
      { id: "2", tier: 1, points: "2.00", pointsRaw: (2n * DAY).toString(), heldSince: Number(T0), held: false },
    ]);
    expect(shadesOf(undefined)).toEqual([]);
  });
});

describe("points formatting", () => {
  it("formats raw units with two decimals, rounding toward zero", () => {
    expect(formatPoints(0n)).toBe("0.00");
    expect(formatPoints(POINT_UNIT)).toBe("1.00");
    expect(formatPoints(POINT_UNIT - 1n)).toBe("0.99");
    expect(formatPoints(863n)).toBe("0.00");
    expect(formatPoints(864n)).toBe("0.01");
    expect(formatPoints(POINT_UNIT * 1_234_567n + POINT_UNIT / 2n)).toBe("1,234,567.50");
    expect(formatPoints(POINT_UNIT * 1_234n, false)).toBe("1234.00");
    expect(formatPoints(POINT_UNIT + 1n, false, 6)).toBe("1.000011");
  });
  it("formats spans with days", () => {
    expect(formatSpan(59)).toBe("00:00:59");
    expect(formatSpan(86_400 * 3 + 3661)).toBe("3d 01:01:01");
    expect(formatSpan(-1)).toBe("00:00:00");
  });
  it("projects the live counter and stops at the snapshot", () => {
    expect(projectPoints(100n, 30, 1000, 10, null)).toBe(400n);
    expect(projectPoints(100n, 30, 1000, 10, 1004)).toBe(220n);
    expect(projectPoints(100n, 30, 1000, 10, 900)).toBe(100n);
    expect(projectPoints(100n, 30, 1000, -5, null)).toBe(100n);
  });
});

describe("snapshot config", () => {
  it("parses ISO-8601 and treats anything else as not announced", () => {
    expect(parseSnapshot("2027-01-15T00:00:00Z")).toBe(BigInt(Date.UTC(2027, 0, 15) / 1000));
    expect(parseSnapshot("2027-01-15T02:00:00+02:00")).toBe(BigInt(Date.UTC(2027, 0, 15) / 1000));
    expect(parseSnapshot(undefined)).toBeNull();
    expect(parseSnapshot("")).toBeNull();
    expect(parseSnapshot("  ")).toBeNull();
    expect(parseSnapshot("soon")).toBeNull();
    expect(parseSnapshot("1736899200")).toBeNull();
    expect(parseSnapshot("2027-13-45")).toBeNull();
  });
});

describe("points API input", () => {
  it("validates the address parameter", () => {
    expect(parseAddressParam(A)).toBe(getAddress(A));
    expect(parseAddressParam("0X00000000000000000000000000000000000000aa")).toBeNull();
    expect(parseAddressParam("0x52908400098527886E0F7030069857D2E4169EE7")).toBe("0x52908400098527886E0F7030069857D2E4169EE7");
    expect(parseAddressParam("0x52908400098527886e0f7030069857d2e4169ee7")).toBe("0x52908400098527886E0F7030069857D2E4169EE7");
    expect(parseAddressParam("0x1234")).toBeNull();
    expect(parseAddressParam("0x00000000000000000000000000000000000000zz")).toBeNull();
    expect(parseAddressParam("vitalik.eth")).toBeNull();
    expect(parseAddressParam("")).toBeNull();
    expect(parseAddressParam(undefined)).toBeNull();
  });

  it("answers 400 for an invalid address", async () => {
    const { GET } = await import("../app/api/points/[address]/route");
    for (const bad of ["nope", "0x123", "0x00000000000000000000000000000000000000zz", "%20"]) {
      const res = await GET(new Request("http://x/api/points/" + bad), { params: Promise.resolve({ address: bad }) });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "Invalid address" });
    }
  });

  it("answers { launched: false } before deploy, like /api/stats", async () => {
    const { GET } = await import("../app/api/points/[address]/route");
    const res = await GET(new Request("http://x"), { params: Promise.resolve({ address: A }) });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ launched: false });
    const board = await (await import("../app/api/points/route")).GET();
    expect(board.status).toBe(200);
    expect(board.headers.get("Cache-Control")).toBe("public, s-maxage=60, stale-while-revalidate=300");
    expect(await board.json()).toEqual({ launched: false });
  });
});
