import { NextResponse } from "next/server";
import { readPointsBoard } from "@/lib/points-server";

export const runtime = "nodejs";
// Read per request (never at build time); the ledger is incremental and responses are CDN cached.
export const dynamic = "force-dynamic";

/** Obol Points Season 1: totals and the top 100 holders. `{ launched: false }` before deploy. */
export async function GET() {
  try {
    const board = await readPointsBoard();
    return NextResponse.json(board, {
      headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" },
    });
  } catch {
    return NextResponse.json({ error: "Chain unavailable" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
