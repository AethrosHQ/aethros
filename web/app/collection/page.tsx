import type { Metadata } from "next";
import { LaunchingSoon } from "@/components/LaunchingSoon";
import { PageTitle } from "@/components/ui";
import { tryDeployment } from "@/lib/contracts";
import { CollectionClient } from "./CollectionClient";

export const metadata: Metadata = { title: "Collection" };

export default function CollectionPage() {
  if (!tryDeployment()) return <LaunchingSoon what="The Collection" />;
  return (
    <>
      <PageTitle kicker="All Shades" title="The Collection">
        Everything here is read from Elysium: the Reserve that fills Shade wallets, the escrow held for summons in
        flight, and the HYPE locked inside every living Shade.
      </PageTitle>
      <CollectionClient />
    </>
  );
}
