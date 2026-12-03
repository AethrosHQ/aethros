import { NextResponse } from "next/server";
import { parseAddressParam } from "@/lib/points";
import { readPointsAccount } from "@/lib/points-server";

export const runtime = "nodejs";
// Read per request (never at build time); answered from the same incremental ledger as /api/points.
export const dynamic = "force-dynamic";

/**
 * Obol Points for one address: points, rank, current rate and every Shade it has held. 400 for
 * an invalid address; an address that never held a Shade answers 200 with zero.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ address: string }> }) {
  const { address: raw } = await params;
  const address = parseAddressParam(raw);
  if (!address) {
    return NextResponse.json({ error: "Invalid address" }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const account = await readPointsAccount(address);
    return NextResponse.json(account, {
      headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" },
    });
  } catch {
    return NextResponse.json({ error: "Chain unavailable" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
