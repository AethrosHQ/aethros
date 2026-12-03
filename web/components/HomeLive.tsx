"use client";
import { useReadContract } from "wagmi";
import { formatHype } from "@/lib/format";
import { DEFAULT_PRICE_WEI, MAX_SUPPLY } from "@/lib/protocol";
import { summoningUrnAbi } from "@/lib/abi";
import { useAddresses, useDeployment } from "@/lib/deployment-context";
import { tierAvailability } from "@/lib/tiers";
import { useStats } from "@/lib/use-stats";
import { CountUp } from "./motion/CountUp";
import { OddsTable } from "./OddsTable";
import { Figure } from "./ui";

const fmtInt = (v: bigint) => v.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const fmtHype = (v: bigint) => formatHype(v, 2, true);

/** A HYPE figure that counts up: small faint glyph, big number. */
function CountHype({ value }: { value: string | null | undefined }) {
  if (value == null) return <>—</>;
  return (
    <>
      <span aria-hidden className="mr-2 align-[0.12em] text-[0.55em] text-fg-faint">◈</span>
      <CountUp to={BigInt(value)} format={fmtHype} />
      <span className="sr-only"> HYPE</span>
    </>
  );
}

/** Shades minted · HYPE locked · paid out via Harvest · summons. Dashes with "live at launch" before. */
export function HomeStats() {
  const deployed = useDeployment();
  const { data: s, isError } = useStats();
  const live = deployed && s?.launched ? s : null;
  const pre = !deployed || (s && !s.launched);
  const hint = (h: string) => (pre ? "live at launch" : isError ? "unavailable right now" : h);
  return (
    <dl className="cells rv-stagger grid-cols-2 lg:grid-cols-4">
      <Figure
        label="Shades minted"
        progress={live ? Number(live.totalMinted) / MAX_SUPPLY : 0}
        hint={hint(live ? `${live.liveShades} living · ${Number(live.totalMinted) - live.liveShades} ascended` : "of 3,333")}
      >
        {live ? <CountUp to={BigInt(live.totalMinted)} format={fmtInt} /> : "—"}
      </Figure>
      <Figure label="HYPE locked in Shades" progress={live ? 1 : 0} hint={hint("sum of every living Shade wallet")}>
        {live ? <CountHype value={live.locked} /> : "—"}
      </Figure>
      <Figure label="Paid out via Harvest" progress={live && live.harvestPaid ? 1 : 0} hint={hint(live ? `${live.harvestCount} harvests` : "net of bounties")}>
        {live ? <CountHype value={live.harvestPaid} /> : "—"}
      </Figure>
      <Figure label="Summons" progress={live ? 1 : 0} hint={hint("commit transactions")}>
        {live ? <CountUp to={BigInt(live.summons)} format={fmtInt} /> : "—"}
      </Figure>
    </dl>
  );
}

export function HomeOdds() {
  const deployed = useDeployment();
  return deployed ? <LiveOdds /> : <OddsTable rich tiers={null} price={DEFAULT_PRICE_WEI} caption="Tier odds, wallet multiples and harvest weights" />;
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
      rich
      tiers={tierAvailability(maxTier)}
      loading={isLoading}
      price={s?.launched ? BigInt(s.price) : undefined}
      caption="Tier odds, wallet multiples, harvest weights and current availability for one Shade"
    />
  );
}
