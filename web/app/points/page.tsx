import type { Metadata } from "next";
import { PointsRateTable } from "@/components/PointsRateTable";
import { PageTitle, Panel, StatusDot } from "@/components/ui";
import { tryDeployment } from "@/lib/contracts";
import { X_HANDLE, X_URL } from "@/lib/links";
import { formatUtc, POINTS_SNAPSHOT, SEASON } from "@/lib/points";
import { PointsBoardSection, SnapshotStatus, YourPoints } from "./PointsClient";

export const metadata: Metadata = {
  title: "Obol Points",
  description: "Every Shade earns Obol Points each day by tier. Season 1 points are planned to shape the AETHROS token airdrop.",
};

const RULES: Array<{ title: string; body: string }> = [
  { title: "Per second", body: "A Shade earns its tier's points per day, counted every second: weight × seconds held ÷ 86,400." },
  { title: "Seller keeps", body: "When a Shade changes hands, the points it already earned stay with the address that held it." },
  { title: "Buyer starts", body: "The new holder starts earning from the block of the transfer. Moving a Shade between your own wallets adds nothing." },
  { title: "Ascend", body: "Ascend burns the Shade and stops its accrual. Points earned before stay." },
  { title: "Snapshot", body: "The snapshot ends Season 1. Nothing accrues after it." },
];

function SectionLabel({ index, label }: { index: string; label: string }) {
  return (
    <p className="label mb-4" data-decode>
      <span className="text-fg-muted">{index}</span> / {label}
    </p>
  );
}

export default function PointsPage() {
  const deployed = !!tryDeployment();
  const snapshot = POINTS_SNAPSHOT === null ? null : Number(POINTS_SNAPSHOT);
  return (
    <>
      <PageTitle
        kicker={`Season ${SEASON} / Obol Points`}
        title={
          <>
            Obol <span className="em">Points</span>
          </>
        }
        aside={<SnapshotStatus snapshot={snapshot} deployed={deployed} />}
      >
        <p>
          Every Shade earns points each day by tier. Points measure time held and are planned to shape the AETHROS
          token airdrop.
        </p>
        <p className="mt-4 font-mono text-[11.5px] text-fg-faint">
          Season {SEASON} · weight × days held · snapshot{" "}
          {snapshot === null ? (
            <>
              announced on{" "}
              <a href={X_URL} target="_blank" rel="noopener noreferrer" className="u-draw text-fg-muted hover:text-fg">
                X
              </a>
            </>
          ) : (
            <span className="text-fg-muted">{formatUtc(snapshot)}</span>
          )}
        </p>
      </PageTitle>

      <div className="flex flex-col gap-12 sm:gap-16">

        {deployed ? (
          <YourPoints snapshot={snapshot} />
        ) : (
          <Panel className="flex flex-col items-start gap-3 p-6 sm:p-8">
            <span className="inline-flex items-center gap-2 font-mono text-[11.5px] text-fg-muted">
              <StatusDot tone="idle" />
              Season {SEASON} · not started
            </span>
            <p className="text-[22px] font-medium tracking-tight sm:text-[26px]">Points start with the first summon.</p>
            <p className="max-w-xl text-[14px] leading-relaxed text-fg-muted">
              From the first Shade revealed, every holder earns by tier and time held. Follow{" "}
              <a href={X_URL} target="_blank" rel="noopener noreferrer" className="u-draw text-fg hover:text-accent">
                {X_HANDLE}
              </a>{" "}
              for the launch.
            </p>
          </Panel>
        )}

        <div className="grid gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-12">
          <section aria-labelledby="rates-title">
            <SectionLabel index="01" label="Rates" />
            <h2 id="rates-title" className="mb-5 text-[24px] leading-tight tracking-display sm:text-[30px]">
              Points per Shade, <span className="em">per day</span>
            </h2>
            <div className="rv panel px-4 py-2 sm:px-6">
              <PointsRateTable />
            </div>
          </section>

          <section aria-labelledby="rules-title">
            <SectionLabel index="02" label="Rules" />
            <h2 id="rules-title" className="mb-5 text-[24px] leading-tight tracking-display sm:text-[30px]">
              Time held is <span className="em">time held</span>
            </h2>
            <ol className="rv-stagger border-t border-line">
              {RULES.map((r, i) => (
                <li key={r.title} className="grid grid-cols-[28px_minmax(0,1fr)] gap-x-3 border-b border-line py-3.5 sm:grid-cols-[28px_120px_minmax(0,1fr)]">
                  <span className="pt-[3px] font-mono text-[11px] text-fg-faint">{String(i + 1).padStart(2, "0")}</span>
                  <span className="text-[14px] font-medium text-fg">{r.title}</span>
                  <span className="col-start-2 mt-1 text-[13.5px] leading-relaxed text-fg-muted sm:col-start-3 sm:mt-0">{r.body}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>

        {deployed && <PointsBoardSection />}

        <p className="border-t border-line pt-5 font-mono text-[11.5px] leading-relaxed text-fg-faint">
          Points are a measurement, not a token or a promise. The airdrop allocation will be announced before the snapshot.
        </p>
      </div>
    </>
  );
}
