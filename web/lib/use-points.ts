"use client";
import { useQuery } from "@tanstack/react-query";
import type { PointsAccount, PointsBoard } from "./points";

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  return r.json();
}

/** Season totals and the top 100 from the cached /api/points route. */
export function usePointsBoard(enabled = true) {
  return useQuery({ queryKey: ["points"], enabled, refetchInterval: 60_000, queryFn: () => getJson<PointsBoard>("/api/points") });
}

/** One address's points, rank and Shades from /api/points/<address>. */
export function usePointsAccount(address: string | undefined) {
  return useQuery({
    queryKey: ["points", address?.toLowerCase()],
    enabled: !!address,
    refetchInterval: 60_000,
    queryFn: () => getJson<PointsAccount>(`/api/points/${address}`),
  });
}
