// Chunked eth_getLogs scanning that adapts to RPC range limits, backs off on rate limits,
// and can resume from a cursor so polling only fetches new blocks.

export const DEFAULT_LOG_CHUNK = 5000n;
export const MIN_LOG_CHUNK = 100n;

function errorText(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const parts = [err.message, (err as { details?: string }).details ?? "", (err as { shortMessage?: string }).shortMessage ?? ""];
  let cause = (err as { cause?: unknown }).cause;
  for (let i = 0; cause instanceof Error && i < 5; i++) {
    parts.push(cause.message);
    cause = (cause as { cause?: unknown }).cause;
  }
  return parts.join(" ");
}

function hasStatus(err: unknown, status: number): boolean {
  let e: unknown = err;
  for (let i = 0; e && typeof e === "object" && i < 6; i++) {
    if ((e as { status?: unknown }).status === status) return true;
    e = (e as { cause?: unknown }).cause;
  }
  return false;
}

/** HTTP 429 / provider throttling. These call for a pause, not a smaller range. */
export function isRateLimitError(err: unknown): boolean {
  if (hasStatus(err, 429)) return true;
  return /\b429\b|rate[ -]?limit|too many requests|throttl|request limit|compute units|capacity exceeded/i.test(errorText(err));
}

/** Heuristic: does this RPC error look like a getLogs range / result-size limit? Rate limits never count. */
export function isRangeLimitError(err: unknown): boolean {
  if (isRateLimitError(err)) return false;
  return /range|limit|too many|too large|exceed|10000|response size|query returned more/i.test(errorText(err));
}

/** Halves a chunk size, never below the floor. */
export const halveChunk = (chunk: bigint, floor = MIN_LOG_CHUNK): bigint => (chunk / 2n < floor ? floor : chunk / 2n);

/**
 * First block to scan: NEXT_PUBLIC_START_BLOCK when set, else the deployment's recorded deploy
 * block, else 0.
 */
export function resolveStartBlock(envRaw: string | undefined, deployBlock: number | bigint | undefined): bigint {
  if (envRaw && /^\d+$/.test(envRaw.trim())) return BigInt(envRaw.trim());
  if (deployBlock !== undefined && deployBlock !== null) return BigInt(deployBlock);
  return 0n;
}

export type ScanOptions = {
  chunk?: bigint;
  floor?: bigint;
  /** Retries per range after a rate-limit error before giving up. */
  retries?: number;
  /** First backoff delay; doubles on each retry. */
  backoffMs?: number;
  sleep?: (ms: number) => Promise<void>;
};

type Fetch<T> = (from: bigint, to: bigint) => Promise<T[]>;

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Runs one range fetch with the shared error policy. Returns "halve" when the range must shrink. */
async function fetchRange<T>(fetch: Fetch<T>, from: bigint, to: bigint, size: bigint, o: Required<ScanOptions>): Promise<T[] | "halve"> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetch(from, to);
    } catch (err) {
      if (isRateLimitError(err) && attempt < o.retries) {
        await o.sleep(o.backoffMs * 2 ** attempt);
        continue;
      }
      if (isRangeLimitError(err) && halveChunk(size, o.floor) < size) return "halve";
      throw err;
    }
  }
}

function withDefaults(o: ScanOptions = {}): Required<ScanOptions> {
  return {
    chunk: o.chunk && o.chunk > 0n ? o.chunk : DEFAULT_LOG_CHUNK,
    floor: o.floor ?? MIN_LOG_CHUNK,
    retries: o.retries ?? 3,
    backoffMs: o.backoffMs ?? 1000,
    sleep: o.sleep ?? defaultSleep,
  };
}

/** Fetches logs over [from, to] in ascending chunks. */
export async function scanLogs<T>(fetch: Fetch<T>, from: bigint, to: bigint, opts?: ScanOptions): Promise<T[]> {
  const o = withDefaults(opts);
  const out: T[] = [];
  let size = o.chunk;
  let cursor = from;
  while (cursor <= to) {
    const end = cursor + size - 1n < to ? cursor + size - 1n : to;
    const r = await fetchRange(fetch, cursor, end, size, o);
    if (r === "halve") {
      size = halveChunk(size, o.floor);
      continue;
    }
    out.push(...r);
    cursor = end + 1n;
  }
  return out;
}

/**
 * Scans backward from `to` until at least `want` logs are found or `from` is reached.
 * Returns the logs found, in ascending order (possibly more than `want`).
 */
export async function scanLogsBackward<T>(fetch: Fetch<T>, from: bigint, to: bigint, want: number, opts?: ScanOptions): Promise<T[]> {
  const o = withDefaults(opts);
  const pages: T[][] = [];
  let found = 0;
  let size = o.chunk;
  let hi = to;
  while (hi >= from && found < want) {
    const lo = hi - size + 1n > from ? hi - size + 1n : from;
    const r = await fetchRange(fetch, lo, hi, size, o);
    if (r === "halve") {
      size = halveChunk(size, o.floor);
      continue;
    }
    pages.unshift(r);
    found += r.length;
    hi = lo - 1n;
  }
  return pages.flat();
}

/** Logs accumulated up to and including block `scannedTo`. */
export type LogCursor<T> = { scannedTo: bigint; items: T[] };

/**
 * Advances a cursor to `latest`, fetching only blocks after `cursor.scannedTo` (or from `start`
 * when there is no cursor yet). A failed scan throws and leaves the old cursor intact.
 */
export async function advanceCursor<T>(
  cursor: LogCursor<T> | undefined,
  start: bigint,
  latest: bigint,
  fetch: Fetch<T>,
  opts?: ScanOptions,
): Promise<LogCursor<T>> {
  const from = cursor ? cursor.scannedTo + 1n : start;
  if (from > latest) return cursor ?? { scannedTo: start - 1n, items: [] };
  const fresh = await scanLogs(fetch, from, latest, opts);
  return { scannedTo: latest, items: [...(cursor?.items ?? []), ...fresh] };
}

/**
 * Keeps the most recent `want` logs: the first call scans backward from `latest`, later calls
 * only scan forward from the cursor.
 */
export async function advanceRecent<T>(
  cursor: LogCursor<T> | undefined,
  start: bigint,
  latest: bigint,
  want: number,
  fetch: Fetch<T>,
  opts?: ScanOptions,
): Promise<LogCursor<T>> {
  if (!cursor) {
    const items = await scanLogsBackward(fetch, start, latest, want, opts);
    return { scannedTo: latest < start ? start - 1n : latest, items: items.slice(-want) };
  }
  const next = await advanceCursor(cursor, start, latest, fetch, opts);
  return { ...next, items: next.items.slice(-want) };
}

/** Unique values in first-seen order. */
export function uniqueIds(ids: readonly bigint[]): bigint[] {
  return [...new Set(ids)];
}
