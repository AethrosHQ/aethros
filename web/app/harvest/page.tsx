import type { Metadata } from "next";
import { LaunchingSoon } from "@/components/LaunchingSoon";
import { PageTitle } from "@/components/ui";
import { tryDeployment } from "@/lib/contracts";
import { HarvestClient } from "./HarvestClient";

export const metadata: Metadata = { title: "Harvest" };

export default function HarvestPage() {
  if (!tryDeployment()) return <LaunchingSoon what="The Harvest" />;
  return (
    <>
      <PageTitle kicker="Once a day" title="The Harvest">
        The pool gathers 10% of every summon and 5% of every Ascend. Once every 24 hours anyone can harvest it: the
        HYPE is shared across all living Shades by tier weight, and the caller keeps a small bounty.
      </PageTitle>
      <HarvestClient />
    </>
  );
}
