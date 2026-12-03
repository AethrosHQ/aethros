import type { Metadata } from "next";
import { DisclaimerGate } from "@/components/DisclaimerGate";
import { LaunchingSoon } from "@/components/LaunchingSoon";
import { PageTitle } from "@/components/ui";
import { tryDeployment } from "@/lib/contracts";
import { SummonClient } from "./SummonClient";

export const metadata: Metadata = { title: "Summon" };

export default function SummonPage() {
  if (!tryDeployment()) return <LaunchingSoon what="Summoning" title="Summon" />;
  return (
    <>
      <PageTitle kicker="Protocol / Summon" title={<>Summon a <span className="em">Shade</span></>}>
        Commit now, reveal after the target block. The tier is drawn from that block&rsquo;s hash and fixes how much
        HYPE is locked in the Shade&rsquo;s wallet.
      </PageTitle>
      <DisclaimerGate>
        <SummonClient />
      </DisclaimerGate>
    </>
  );
}
