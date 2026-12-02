"use client";
import { useQuery } from "@tanstack/react-query";
import type { Stats } from "./stats";

/** Collection statistics from the cached /api/stats route. */
export function useStats() {
  return useQuery({
    queryKey: ["stats"],
    refetchInterval: 60_000,
    queryFn: async (): Promise<Stats> => {
      const r = await fetch("/api/stats");
      if (!r.ok) throw new Error(`stats ${r.status}`);
      return r.json();
    },
  });
}
