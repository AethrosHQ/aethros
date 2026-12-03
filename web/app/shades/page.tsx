import type { Metadata } from "next";
import { LaunchingSoon } from "@/components/LaunchingSoon";
import { PageTitle } from "@/components/ui";
import { tryDeployment } from "@/lib/contracts";
import { ShadesClient } from "./ShadesClient";

export const metadata: Metadata = { title: "My Shades" };

export default function ShadesPage() {
  if (!tryDeployment()) return <LaunchingSoon what="Your Shade portfolio" title="My Shades" />;
  return (
    <>
      <PageTitle kicker="Portfolio / My Shades" title={<>Your <span className="em">Shades</span></>}>
        Value is the locked wallet plus pending Harvest rewards. Settle moves rewards into the wallet; Ascend burns
        the Shade and pays you 95% of its value.
      </PageTitle>
      <ShadesClient />
    </>
  );
}
