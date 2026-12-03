// Obol Points, Season 1. Pure rules and math shared by the server engine, the API routes and the
// page. Points are kept as exact bigint "point-seconds": a Shade of weight w held for s seconds
// earns w × s units, and POINT_UNIT (86,400) units make one point. Nothing here touches the chain.
import { getAddress, isAddress } from "viem";

/** Points per Shade per day, by tier id (Common, Rare, Epic, Legendary, Mythic). Equal to the harvest weights. */
export const POINTS_PER_DAY = [1, 2, 4, 10, 30] as const;

/** Units per point: one point is one weight-day, so the raw value counts weight × seconds. */
export const POINT_UNIT = 86_400n;

export const SEASON = 1;

/** Leaderboard length served by /api/points. */
export const LEADERBOARD_SIZE = 100;

const ZERO = "0x0000000000000000000000000000000000000000";

/** Points per day for a tier; unknown tiers clamp to the nearest defined one. */
export function pointsPerDay(tier: number): number {
  return POINTS_PER_DAY[Math.max(0, Math.min(POINTS_PER_DAY.length - 1, tier))];
}

/** One ShadeNFT Transfer with the timestamp of its block. A mint comes from the zero address, a burn goes to it. */
export type PointEvent = {
  id: bigint;
  from: string;
  to: string;
  /** Unix seconds of the event's block. */
  timestamp: bigint;
  block: bigint;
  logIndex: number;
};

export type HoldingPoints = {
  id: bigint;
  tier: number;
  /** Unix seconds the address received the Shade. */
  heldFrom: bigint;
  /** Unix seconds it left (transfer or Ascend), or null while still held. */
  heldTo: bigint | null;
  /** Raw point units earned in this holding (weight × seconds counted). */
  points: bigint;
};

export type HolderPoints = {
  /** Raw point units: divide by POINT_UNIT for points. */
  points: bigint;
  /** One entry per holding period, oldest first. */
  perShade: HoldingPoints[];
  /** Points per day earned right now (0 once the season is closed). */
  ratePerDay: number;
};

/** Sorts events into chain order: block, then log index. Returns a new array. */
export function sortEvents(events: readonly PointEvent[]): PointEvent[] {
  return [...events].sort((a, b) => (a.block === b.block ? a.logIndex - b.logIndex : a.block < b.block ? -1 : 1));
}

const min = (a: bigint, b: bigint) => (a < b ? a : b);

/**
 * Points per address from the full Transfer history.
 *
 * - A Shade earns its tier's weight per day for the address holding it, from the Transfer in to
 *   the Transfer out (or `now`). Earned points stay with the address that earned them.
 * - Ascend burns the Shade, which ends the holding.
 * - Accrual stops at `snapshot` when given. A holding that starts after it earns nothing.
 *
 * Addresses in the result are lowercase. `events` may be in any order; `tiers` maps every minted id.
 */
export function computePoints(
  events: readonly PointEvent[],
  tiers: ReadonlyMap<bigint, number>,
  now: bigint,
  snapshot?: bigint | null,
): Map<string, HolderPoints> {
  const cap = snapshot != null && snapshot < now ? snapshot : now;
  const open = new Map<bigint, { holder: string; since: bigint }>();
  const out = new Map<string, HolderPoints>();

  const holder = (addr: string): HolderPoints => {
    let h = out.get(addr);
    if (!h) {
      h = { points: 0n, perShade: [], ratePerDay: 0 };
      out.set(addr, h);
    }
    return h;
  };
  const close = (id: bigint, addr: string, since: bigint, until: bigint | null) => {
    const tier = tiers.get(id) ?? 0;
    const end = min(until ?? now, cap);
    const seconds = end > since ? end - since : 0n;
    const points = BigInt(pointsPerDay(tier)) * seconds;
    const h = holder(addr);
    h.points += points;
    h.perShade.push({ id, tier, heldFrom: since, heldTo: until, points });
    // Still held and the season still open: this Shade adds to the address's current rate.
    if (until === null && cap === now && since <= now) h.ratePerDay += pointsPerDay(tier);
  };

  for (const e of sortEvents(events)) {
    const to = e.to.toLowerCase();
    // The open holding (if any) belongs to the sender; it ends here and its points stay with it.
    const prev = open.get(e.id);
    if (prev) close(e.id, prev.holder, prev.since, e.timestamp);
    open.delete(e.id);
    if (to !== ZERO) open.set(e.id, { holder: to, since: e.timestamp });
  }
  for (const [id, o] of open) close(id, o.holder, o.since, null);
  return out;
}

export type RankedHolder = { address: string; points: bigint; ratePerDay: number; shades: number };

/**
 * Holders ordered for the leaderboard: points descending, then address ascending, so ties are
 * deterministic. Addresses that have neither points nor a current rate are left out. `shades`
 * counts the Shades held now.
 */
export function rankHolders(holders: ReadonlyMap<string, HolderPoints>): RankedHolder[] {
  const rows: RankedHolder[] = [];
  for (const [address, h] of holders) {
    const shades = h.perShade.filter((s) => s.heldTo === null).length;
    if (h.points === 0n && h.ratePerDay === 0) continue;
    rows.push({ address: address.toLowerCase(), points: h.points, ratePerDay: h.ratePerDay, shades });
  }
  return rows.sort((a, b) =>
    a.points !== b.points ? (a.points > b.points ? -1 : 1) : a.address < b.address ? -1 : a.address > b.address ? 1 : 0,
  );
}

export type ShadePoints = { id: string; tier: number; points: string; pointsRaw: string; heldSince: number; held: boolean };

/**
 * One row per Shade an address has held: points summed over every holding of that id, the start
 * of the latest holding, and whether it is still held. Held Shades first, then by id.
 */
export function shadesOf(h: HolderPoints | undefined): ShadePoints[] {
  if (!h) return [];
  const byId = new Map<bigint, { tier: number; points: bigint; heldSince: bigint; held: boolean }>();
  for (const s of h.perShade) {
    const cur = byId.get(s.id);
    if (!cur) byId.set(s.id, { tier: s.tier, points: s.points, heldSince: s.heldFrom, held: s.heldTo === null });
    else {
      cur.points += s.points;
      if (s.heldFrom >= cur.heldSince) {
        cur.heldSince = s.heldFrom;
        cur.held = s.heldTo === null;
      }
    }
  }
  return [...byId.entries()]
    .sort(([a, x], [b, y]) => (x.held !== y.held ? (x.held ? -1 : 1) : a < b ? -1 : a > b ? 1 : 0))
    .map(([id, s]) => ({
      id: id.toString(),
      tier: s.tier,
      points: formatPoints(s.points, false),
      pointsRaw: s.points.toString(),
      heldSince: Number(s.heldSince),
      held: s.held,
    }));
}

/**
 * Raw point units as points with exactly `decimals` fractional digits (2 by default), rounded
 * toward zero, never through floating point. "1,234.56".
 */
export function formatPoints(raw: bigint, group = true, decimals = 2): string {
  const neg = raw < 0n;
  const abs = neg ? -raw : raw;
  const scale = 10n ** BigInt(decimals);
  const scaled = (abs * scale) / POINT_UNIT;
  const int = scaled / scale;
  const intStr = group ? int.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",") : int.toString();
  const out = decimals > 0 ? `${intStr}.${(scaled % scale).toString().padStart(decimals, "0")}` : intStr;
  return neg && scaled !== 0n ? `-${out}` : out;
}

/**
 * The snapshot that ends Season 1, from NEXT_PUBLIC_POINTS_SNAPSHOT (ISO-8601), as unix seconds.
 * Unset, blank or unparseable means "not announced yet" (null).
 */
export function parseSnapshot(raw: string | undefined | null): bigint | null {
  if (!raw || !raw.trim()) return null;
  const s = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}/.test(s)) return null;
  const ms = Date.parse(s);
  if (!Number.isFinite(ms)) return null;
  return BigInt(Math.floor(ms / 1000));
}

/** The Season 1 snapshot from the build environment. */
export const POINTS_SNAPSHOT: bigint | null = parseSnapshot(process.env.NEXT_PUBLIC_POINTS_SNAPSHOT);

/**
 * Validates the address route param. Any letter case is accepted (no checksum required); the
 * result is the checksummed address, or null when it is not a 20-byte hex address.
 */
export function parseAddressParam(raw: string | undefined | null): `0x${string}` | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(s) || !isAddress(s, { strict: false })) return null;
  return getAddress(s.toLowerCase());
}

/** Seconds as "12d 04:05:06" (days only when there are any). Negative values clamp to zero. */
export function formatSpan(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const d = Math.floor(s / 86_400);
  const pad = (n: number) => n.toString().padStart(2, "0");
  const hms = `${pad(Math.floor((s % 86_400) / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
  return d > 0 ? `${d}d ${hms}` : hms;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Unix seconds as "15 Jan 2027, 00:00 UTC", the same on server and client. */
export function formatUtc(seconds: number | bigint): string {
  const d = new Date(Number(seconds) * 1000);
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

/**
 * Raw points at `elapsed` seconds after a server reading, for the live counter: the base plus
 * ratePerDay units per second, stopping at the snapshot when there is one.
 */
export function projectPoints(base: bigint, ratePerDay: number, asOf: number, elapsed: number, snapshot: number | null): bigint {
  let secs = Math.max(0, Math.floor(elapsed));
  if (snapshot !== null) secs = Math.max(0, Math.min(secs, snapshot - asOf));
  return base + BigInt(ratePerDay) * BigInt(secs);
}

// ---- API payloads (shared by the routes and the page) ----

export type PointsLeader = { address: string; points: string; pointsRaw: string; ratePerDay: number; shades: number };

export type PointsBoard =
  | { launched: false }
  | {
      launched: true;
      season: number;
      /** ISO-8601 snapshot time, or null while it is not announced. */
      snapshot: string | null;
      /** True once the snapshot has passed. */
      closed: boolean;
      /** Unix seconds of the first mint, or null before it. */
      startedAt: number | null;
      /** Unix seconds the figures were computed at. */
      asOf: number;
      totalPoints: string;
      totalPointsRaw: string;
      totalRatePerDay: number;
      holders: number;
      top: PointsLeader[];
      updatedAtBlock: string;
    };

export type PointsAccount =
  | { launched: false }
  | {
      launched: true;
      address: string;
      points: string;
      pointsRaw: string;
      /** 1-based leaderboard position, or null when the address has no points. */
      rank: number | null;
      holders: number;
      ratePerDay: number;
      asOf: number;
      snapshot: string | null;
      shades: ShadePoints[];
      updatedAtBlock: string;
    };
