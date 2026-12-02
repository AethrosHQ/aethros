import type { Metadata } from "next";
import { LaunchingSoon } from "@/components/LaunchingSoon";
import { PageTitle } from "@/components/ui";
import { tryDeployment } from "@/lib/contracts";
import { ShadesClient } from "./ShadesClient";

export const metadata: Metadata = { title: "My Shades" };

export default function ShadesPage() {
  if (!tryDeployment()) return <LaunchingSoon what="Your Shade gallery" />;
  return (
    <>
      <PageTitle kicker="Your souls" title="My Shades">
        Each Shade&rsquo;s value is its locked wallet plus pending Harvest rewards. Settle moves rewards into the
        wallet; Ascend burns the Shade and pays you 95% of its value.
      </PageTitle>
      <ShadesClient />
    </>
  );
}
