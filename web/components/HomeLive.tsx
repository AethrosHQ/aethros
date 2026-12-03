"use client";
import { useReadContract } from "wagmi";
import { summoningUrnAbi } from "@/lib/abi";
import { useAddresses, useDeployment } from "@/lib/deployment-context";
import { tierAvailability } from "@/lib/tiers";
import { useStats } from "@/lib/use-stats";
import { OddsTable } from "./OddsTable";
import { Figure, FigureHype } from "./ui";

/** Shades minted · HYPE locked · paid out via Harvest · summons. Dashes with "live at launch" before. */
export function HomeStats() {
  const deployed = useDeployment();
  const { data: s, isError } = useStats();
  const live = deployed && s?.launched ? s : null;
  const pre = !deployed || (s && !s.launched);
  const hint = (h: string) => (pre ? "live at launch" : isError ? "unavailable right now" : h);
  return (
    <dl className="cells grid-cols-2 lg:grid-cols-4">
      <Figure label="Shades minted" hint={hint(live ? `${live.liveShades} living · ${Number(live.totalMinted) - live.liveShades} ascended` : "of 3,333")}>
        {live ? Number(live.totalMinted).toLocaleString("en-US") : "—"}
      </Figure>
      <Figure label="HYPE locked in Shades" hint={hint("sum of every living Shade wallet")}>
        {live ? <FigureHype value={live.locked} /> : "—"}
      </Figure>
      <Figure label="Paid out via Harvest" hint={hint(live ? `${live.harvestCount} harvests` : "net of bounties")}>
        {live ? <FigureHype value={live.harvestPaid} /> : "—"}
      </Figure>
      <Figure label="Summons" hint={hint("commit transactions")}>
        {live ? Number(live.summons).toLocaleString("en-US") : "—"}
      </Figure>
    </dl>
  );
}

export function HomeOdds() {
  const deployed = useDeployment();
  return deployed ? <LiveOdds /> : <OddsTable tiers={null} caption="Tier odds, wallet multiples and harvest weights" />;
}

function LiveOdds() {
  const { urn } = useAddresses();
  const { data: s } = useStats();
  const { data: maxTier, isLoading } = useReadContract({
    address: urn,
    abi: summoningUrnAbi,
    functionName: "currentMaxTier",
    args: [1],
    query: { refetchInterval: 15_000 },
  });
  return (
    <OddsTable
      tiers={tierAvailability(maxTier)}
      loading={isLoading}
      price={s?.launched ? BigInt(s.price) : undefined}
      caption="Tier odds, wallet multiples, harvest weights and current availability for one Shade"
    />
  );
}
