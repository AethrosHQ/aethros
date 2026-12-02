// Chunked eth_getLogs scanning that adapts to RPC range limits.

export const DEFAULT_LOG_CHUNK = 5000n;
export const MIN_LOG_CHUNK = 100n;

/** Heuristic: does this RPC error look like a getLogs range / result-size limit? */
export function isRangeLimitError(err: unknown): boolean {
  const text = err instanceof Error ? `${err.message} ${(err as { details?: string }).details ?? ""}` : String(err);
  return /range|limit|too many|too large|exceed|10000|response size|query returned more/i.test(text);
}

/** Halves a chunk size, never below the floor. */
export const halveChunk = (chunk: bigint, floor = MIN_LOG_CHUNK): bigint => (chunk / 2n < floor ? floor : chunk / 2n);

/** First block of the scan from NEXT_PUBLIC_START_BLOCK (default 0). */
export function startBlockFromEnv(raw: string | undefined): bigint {
  return raw && /^\d+$/.test(raw.trim()) ? BigInt(raw.trim()) : 0n;
}

/**
 * Fetches logs over [from, to] in chunks, halving the chunk when the RPC rejects a range.
 * `fetch` must return the logs of one inclusive range. Ranges are scanned in ascending order.
 */
export async function scanLogs<T>(
  fetch: (from: bigint, to: bigint) => Promise<T[]>,
  from: bigint,
  to: bigint,
  chunk: bigint = DEFAULT_LOG_CHUNK,
  floor: bigint = MIN_LOG_CHUNK,
): Promise<T[]> {
  const out: T[] = [];
  let size = chunk < 1n ? 1n : chunk;
  let cursor = from;
  while (cursor <= to) {
    const end = cursor + size - 1n < to ? cursor + size - 1n : to;
    try {
      out.push(...(await fetch(cursor, end)));
      cursor = end + 1n;
    } catch (err) {
      const next = halveChunk(size, floor);
      if (next < size && isRangeLimitError(err)) {
        size = next;
        continue;
      }
      throw err;
    }
  }
  return out;
}

/** Unique token ids received by an address, in first-seen order, from Transfer log args. */
export function receivedTokenIds(logs: ReadonlyArray<{ args: { tokenId?: bigint } }>): bigint[] {
  const seen = new Set<bigint>();
  for (const l of logs) if (l.args.tokenId !== undefined) seen.add(l.args.tokenId);
  return [...seen];
}
