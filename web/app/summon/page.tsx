import type { Metadata } from "next";
import { DisclaimerGate } from "@/components/DisclaimerGate";
import { LaunchingSoon } from "@/components/LaunchingSoon";
import { PageTitle } from "@/components/ui";
import { tryDeployment } from "@/lib/contracts";
import { SummonClient } from "./SummonClient";

export const metadata: Metadata = { title: "Summon" };

export default function SummonPage() {
  if (!tryDeployment()) return <LaunchingSoon what="Summoning" />;
  return (
    <>
      <PageTitle kicker="The Summoning Urn" title="Summon a Shade">
        Pay the obol, wake a Shade. Its tier is drawn from a future block hash and fixes how much HYPE
        is locked in its wallet.
      </PageTitle>
      <DisclaimerGate>
        <SummonClient />
      </DisclaimerGate>
    </>
  );
}
