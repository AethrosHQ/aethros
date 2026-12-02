"use client";
import { useDeployment } from "@/lib/deployment-context";
import { useStats } from "@/lib/use-stats";
import { Hype, Stat } from "./ui";

export function LiveStats() {
  const deployed = useDeployment();
  const { data: s, isError } = useStats();
  if (!deployed) {
    return <p className="label-pixel text-ghost">Launching soon · Genesis wave of 333 Shades</p>;
  }
  if (isError) return <p className="text-sm text-mist-faint">Live stats are unavailable right now.</p>;
  const ready = s && s.launched;
  return (
    <dl className="grid grid-cols-2 gap-6 sm:grid-cols-4">
      <Stat label="Shades summoned">{ready ? s.totalMinted : "—"}</Stat>
      <Stat label="HYPE locked">{ready ? <Hype wei={BigInt(s.locked)} decimals={2} /> : "—"}</Stat>
      <Stat label="Reserve">{ready ? <Hype wei={BigInt(s.reserve)} decimals={2} /> : "—"}</Stat>
      <Stat label="Wave">{ready ? `${s.reserved} / ${s.waveCap}` : "—"}</Stat>
    </dl>
  );
}
