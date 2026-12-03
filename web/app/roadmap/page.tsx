import type { Metadata } from "next";
import { KineticHeadline } from "@/components/hero/KineticHeadline";
import { HomeChoreo } from "@/components/motion/HomeChoreo";
import { ReleaseNote } from "@/components/roadmap/Changelog";
import { RoadmapTimeline } from "@/components/roadmap/RoadmapTimeline";
import { StatusChip } from "@/components/roadmap/StatusChip";
import { SectionHead } from "@/components/ui";
import { tryDeployment } from "@/lib/contracts";
import { PHASES, RELEASES, releaseContracts, type Status } from "@/lib/roadmap";

export const metadata: Metadata = {
  title: "Roadmap",
  description:
    "What has shipped, what is in progress, and what comes next for AETHROS: the Genesis launch changelog and the plan for the token and beyond.",
};

export default function RoadmapPage() {
  const contracts = releaseContracts(tryDeployment());
  const shipped = RELEASES.reduce((n, r) => n + r.items.length, 0);
  const inProgress = PHASES.filter((p) => p.status === "progress").length;
  const planned = PHASES.filter((p) => p.status === "planned").length;
  const phases = (n: number) => (n === 1 ? "phase" : "phases");
  return (
    <div className="flex flex-col gap-20 sm:gap-28">
      <HomeChoreo />
      <header className="relative -mb-6 flex flex-col gap-8 sm:-mb-10 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <p className="label" data-decode>
            Protocol / Roadmap
          </p>
          <KineticHeadline
            className="mt-4 font-display text-[clamp(52px,9vw,112px)] font-semibold leading-[0.92] tracking-display"
            lines={[[{ text: "Road" }, { text: "map", em: true }]]}
          />
          <p className="intro mt-6 max-w-xl text-[16px] leading-relaxed text-fg-muted sm:text-[17px]" style={{ ["--d" as string]: "320ms" }}>
            What has shipped, what is in progress, and what comes next. Future items are plans, not promises.
          </p>
        </div>
        <dl className="intro grid shrink-0 grid-cols-3 gap-px overflow-hidden rounded-lg border border-line bg-line md:w-[380px]" style={{ ["--d" as string]: "440ms" }}>
          {(
            [
              ["shipped", `${shipped}`, "items"],
              ["progress", `${inProgress}`, phases(inProgress)],
              ["planned", `${planned}`, phases(planned)],
            ] as Array<[Status, string, string]>
          ).map(([s, n, unit]) => (
            <div key={s} className="flex flex-col gap-3 bg-canvas p-3.5 sm:p-4">
              <dt>
                <StatusChip status={s} className="!border-0 !bg-transparent !px-0 !py-0" />
              </dt>
              <dd className="font-mono text-[22px] font-light leading-none text-fg tabular-nums">
                {n} <span className="text-[11px] text-fg-faint">{unit}</span>
              </dd>
            </div>
          ))}
        </dl>
      </header>

      <section aria-label="Changelog">
        <SectionHead index="01" label="Changelog" title={<>Shipped, <span className="em">onchain</span></>}>
          Release notes for what is live today. The AETHROS contracts are deployed and source-verified; the token is a standard Montra ERC-20.
        </SectionHead>
        <div className="flex flex-col gap-6">
          {RELEASES.map((r) => (
            <ReleaseNote key={r.title} release={r} contracts={contracts} />
          ))}
        </div>
      </section>

      <section aria-label="Roadmap">
        <SectionHead index="02" label="Roadmap" title={<>What comes <span className="em">next</span></>}>
          Three phases. Nothing below has a date: each step ships when it is ready and reviewed.
        </SectionHead>
        <RoadmapTimeline phases={PHASES} />
      </section>

      <p className="-mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5 font-mono text-[12px] leading-relaxed text-fg-faint sm:-mt-12">
        <span className="font-medium text-fg">Unaudited. Use at your own risk.</span>
        <span>Future items are plans, not promises.</span>
      </p>
    </div>
  );
}
