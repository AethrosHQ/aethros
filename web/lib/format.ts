// Pure formatting helpers shared by server routes and client components.

const WEI = 10n ** 18n;

/**
 * HYPE amount from wei with at most `decimals` fractional digits, trailing zeros trimmed.
 * Rounds toward zero and never goes through floating point. `group` adds thousands separators
 * (off by default so the result stays parseable, e.g. for metadata number attributes).
 */
export function formatHype(wei: bigint, decimals = 4, group = false): string {
  const neg = wei < 0n;
  const abs = neg ? -wei : wei;
  const int = abs / WEI;
  const frac = (abs % WEI).toString().padStart(18, "0").slice(0, Math.max(0, Math.min(18, decimals))).replace(/0+$/, "");
  const intStr = group ? int.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",") : int.toString();
  const out = frac ? `${intStr}.${frac}` : intStr;
  return neg && out !== "0" ? `-${out}` : out;
}

/**
 * HYPE amount for display with a fixed minimum of fractional digits: at least `min`, at most
 * `max` (trailing zeros past `min` trimmed). Rounds toward zero, like formatHype. "0.80", "2.4512".
 */
export function formatHypeFixed(wei: bigint, min = 2, max = 4): string {
  const s = formatHype(wei, max);
  const [int, frac = ""] = s.split(".");
  return min > 0 ? `${int}.${frac.padEnd(min, "0")}` : s;
}

/** Shortens an address to 0x1234…abcd. */
export function shortAddress(addr: string): string {
  return addr.length > 12 ? `${addr.slice(0, 6)}…${addr.slice(-4)}` : addr;
}

/** Seconds as HH:MM:SS (hours may exceed 24). Negative values clamp to zero. */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(sec)}`;
}

/** Integer percentage of a part over a whole, clamped to 0..100. */
export function percent(part: bigint | number, whole: bigint | number): number {
  const p = Number(part);
  const w = Number(whole);
  if (!(w > 0)) return 0;
  return Math.max(0, Math.min(100, (p / w) * 100));
}
