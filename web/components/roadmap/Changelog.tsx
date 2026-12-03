import { CopyButton } from "@/components/CopyButton";
import { activeChain } from "@/lib/chain";
import { shortAddress } from "@/lib/format";
import { explorerAddressUrl, type ContractRef, type Release } from "@/lib/roadmap";
import { StatusChip } from "./StatusChip";

function Check() {
  return (
    <span aria-hidden className="mt-[3px] flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border border-up/40 bg-up/10 text-[#7EE787]">
      <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
        <path d="M2 6.4 4.8 9 10 3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

/** A release note: date pill, title, checklist, and the deployed contracts with copy and explorer links. */
export function ReleaseNote({ release, contracts }: { release: Release; contracts: ContractRef[] }) {
  const explorer = activeChain.blockExplorers.default.url;
  contracts = release.contracts ?? contracts;
  return (
    <article aria-labelledby={`release-${release.id}`} className="rv panel overflow-hidden">
      <span aria-hidden className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-up/60 via-up/15 to-transparent" />
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-line px-5 py-5 sm:px-8 sm:py-6">
        <span className="rounded-full border border-line-strong bg-raised px-3 py-1 font-mono text-[11.5px] text-fg">
          {release.date}
        </span>
        <h3 id={`release-${release.id}`} className="text-[22px] leading-none tracking-display sm:text-[26px]">
          {release.title}
        </h3>
        <StatusChip status="shipped" className="sm:ml-auto" />
      </header>
      <div className="grid lg:grid-cols-[minmax(0,1fr)_360px]">
        <ul className="rv-stagger flex flex-col gap-4 px-5 py-6 sm:px-8 sm:py-8">
          {release.items.map((item) => (
            <li key={item} className="flex gap-3.5 text-[15px] leading-relaxed text-fg">
              <Check />
              <span>{item}</span>
            </li>
          ))}
        </ul>
        {contracts.length > 0 && (
          <aside
            aria-label="Deployed contracts"
            className="flex flex-col gap-3 border-t border-line px-5 py-6 sm:px-8 sm:py-8 lg:border-l lg:border-t-0"
          >
            <p className="label">
              Contracts · {activeChain.name} {activeChain.id}
            </p>
            <ul className="rv-stagger flex flex-col gap-2">
              {contracts.map((c) => (
                <li
                  key={c.name}
                  className="flex items-center justify-between gap-3 rounded-md border border-line bg-canvas/60 px-3 py-2.5 transition-colors hover:border-line-strong"
                >
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-[13px] font-medium text-fg">{c.name}</span>
                    <a
                      href={explorerAddressUrl(explorer, c.address)}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={c.address}
                      aria-label={`${c.name} on the explorer`}
                      className="u-draw self-start font-mono text-[12px] text-fg-muted transition-colors hover:text-accent"
                    >
                      {shortAddress(c.address)} <span aria-hidden>↗</span>
                    </a>
                  </span>
                  <CopyButton value={c.address} label={c.name} />
                </li>
              ))}
            </ul>
            {release.action && (
              <a
                href={release.action.href}
                target="_blank"
                rel="noopener noreferrer"
                className="link-action self-start font-mono text-[12px]"
              >
                {release.action.label} <span aria-hidden>↗</span>
              </a>
            )}
            {!release.contracts && (
              <p className="mt-1 font-mono text-[11px] leading-relaxed text-fg-faint">Source verified on the explorer.</p>
            )}
          </aside>
        )}
      </div>
    </article>
  );
}
