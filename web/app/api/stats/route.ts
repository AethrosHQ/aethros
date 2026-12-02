import { NextResponse } from "next/server";
import { readStats } from "@/lib/stats";

export const runtime = "nodejs";
// Read per request (never at build time); responses are cached by the CDN and in memory.
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const stats = await readStats();
    return NextResponse.json(stats, {
      headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" },
    });
  } catch {
    return NextResponse.json({ error: "Chain unavailable" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
