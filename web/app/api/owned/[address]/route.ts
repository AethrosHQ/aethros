import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { readOwned } from "@/lib/stats";

export const runtime = "nodejs";
// Read per request (never at build time); answered from the cached supply-wide ownerOf sweep.
export const dynamic = "force-dynamic";

/**
 * Shade ids held by an address, from the same cached ownerOf sweep as /api/stats (30 s per
 * server instance). `block` is where the sweep started: clients scan Transfer logs from there to
 * pick up anything newer, and confirm ownership on chain before showing it.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  if (!isAddress(address, { strict: false })) {
    return NextResponse.json({ error: "Invalid address" }, { status: 400 });
  }
  try {
    const owned = await readOwned(address);
    return NextResponse.json(owned, {
      headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=30" },
    });
  } catch {
    return NextResponse.json({ error: "Chain unavailable" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
