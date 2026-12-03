import Link from "next/link";
import { activeChain } from "@/lib/chain";
import { X_HANDLE, X_URL } from "@/lib/links";
import { GENESIS_WAVE } from "@/lib/protocol";
import { StatusDot } from "./ui";

const LIVE_AT_LAUNCH: Array<{ what: string; detail: string }> = [
  { what: "Summon", detail: "commit / reveal on the SummoningUrn" },
  { what: "My Shades", detail: "wallet values, settle, Ascend, PFP download" },
  { what: "Harvest", detail: "daily distribution with a caller bounty" },
  { what: "Points", detail: "Obol Points by tier and time held, Season 1" },
  { what: "Collection", detail: "Reserve, escrow, tier spread, leaderboard" },
];

/** Shown on app pages until the contracts are deployed on the active network. */
export function LaunchingSoon({ what, title }: { what: string; title: string }) {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8">
      <header className="border-b border-line pb-8">
        <p className="label">Protocol / {title}</p>
        <h1 className="mt-3 text-[34px] leading-[1.05] tracking-tightest sm:text-[46px]">
          Contracts not <span className="em">deployed</span> yet
        </h1>
        <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-fg-muted">
          {what} goes live once the Aethros contracts are deployed on {activeChain.name}. The Genesis wave opens with{" "}
          {GENESIS_WAVE} Shades.
        </p>
      </header>

      <div className="panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3 font-mono text-xs">
          <span className="flex items-center gap-2 text-fg-muted">
            <StatusDot tone="idle" />
            status: not deployed
          </span>
          <span className="text-fg-faint">
            {activeChain.name.toLowerCase()} · chain {activeChain.id}
          </span>
        </div>
        <ul className="divide-y divide-line">
          {LIVE_AT_LAUNCH.map((r) => {
            const here = r.what === title;
            return (
              <li key={r.what} className={`flex items-center justify-between gap-4 px-5 py-3.5 ${here ? "bg-raised/60" : ""}`}>
                <span className="flex min-w-0 items-center gap-3">
                  <span aria-hidden className={`h-3.5 w-3.5 shrink-0 rounded-[3px] border ${here ? "border-accent/60" : "border-line-strong"}`} />
                  <span className="text-[14px] text-fg">{r.what}</span>
                  <span className="hidden truncate text-[13px] text-fg-faint sm:inline">{r.detail}</span>
                </span>
                <span className="shrink-0 font-mono text-[11px] uppercase tracking-[0.08em] text-fg-faint">
                  {here ? <span className="text-fg-muted">this page · </span> : null}pending
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <a href={X_URL} target="_blank" rel="noopener noreferrer" className="btn-secondary">
          Follow {X_HANDLE} on X
        </a>
        <Link href="/#protocol" className="text-[14px] text-fg-muted transition-colors hover:text-fg">
          Read the protocol <span aria-hidden>→</span>
        </Link>
      </div>
      <p className="text-[13px] text-fg-faint">The Shades are still below. The Urn calls them up at launch.</p>
    </div>
  );
}
