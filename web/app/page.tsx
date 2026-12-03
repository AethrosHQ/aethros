import Link from "next/link";
import { CopyButton } from "@/components/CopyButton";
import { HeroTiles } from "@/components/HeroTiles";
import { HomeOdds, HomeStats } from "@/components/HomeLive";
import { ObolRings } from "@/components/ObolRings";
import { SectionHead, StatusDot } from "@/components/ui";
import { activeChain } from "@/lib/chain";
import { tryDeployment } from "@/lib/contracts";
import { GITHUB_URL, LICENSE_URL } from "@/lib/links";
import { ERC6551_REGISTRY } from "@/lib/protocol";

const FLOW = [
  {
    step: "Commit",
    body: "Pay count × price to the Urn. The best tier the Reserve can cover is locked in escrow.",
    meta: "85% reserve · 10% pool · 5% treasury",
  },
  {
    step: "Reveal",
    body: "Once the target block passes, anyone reveals. The seed comes from its ArbSys block hash.",
    meta: "target = block + 2 · expires after 256",
  },
  {
    step: "Shade wallet",
    body: "Each Shade is an ERC-6551 account holding 0.5× to 8× the price. It cannot be spent.",
    meta: "ERC-721 + ERC-6551 · locked",
  },
  {
    step: "Harvest",
    body: "Once a day the pool is shared across every living Shade by tier weight.",
    meta: "every 24 h · 1% bounty · cap 0.1 HYPE",
  },
  {
    step: "Ascend",
    body: "Burn the Shade and receive 95% of everything in its wallet.",
    meta: "95% out · 5% fee to pool",
  },
];

function Arrow() {
  return (
    <svg viewBox="0 0 24 12" className="h-3 w-6 text-line-strong" aria-hidden fill="none" stroke="currentColor" strokeWidth="1">
      <path d="M0 6h22M17 1l5 5-5 5" />
    </svg>
  );
}

export default function Home() {
  const d = tryDeployment();
  const contracts: Array<{ name: string; role: string; address: string | null }> = [
    { name: "ShadeNFT", role: "ERC-721 · tier and seed per token · Ascend", address: d?.nft ?? null },
    { name: "SummoningUrn", role: "Commit / reveal · Reserve · tier cap", address: d?.urn ?? null },
    { name: "HarvestPool", role: "Daily harvest · settle · bounty", address: d?.pool ?? null },
    { name: "ShadeAccount", role: "ERC-6551 account implementation", address: d?.accountImpl ?? null },
    { name: "ERC6551Registry", role: "Canonical registry", address: d?.registry ?? ERC6551_REGISTRY },
  ];
  const explorer = activeChain.blockExplorers.default.url;

  return (
    <div className="flex flex-col gap-24 sm:gap-36">
      {/* Hero */}
      <section className="relative isolate grid items-center gap-14 lg:grid-cols-[1.2fr_1fr] lg:gap-14">
        <ObolRings className="pointer-events-none absolute -right-[260px] top-1/2 z-0 hidden w-[900px] max-w-none -translate-y-1/2 lg:block" />
        <div className="relative z-10 flex flex-col items-start gap-7">
          <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 font-mono text-[11.5px] text-fg-muted">
            <StatusDot tone={d ? "live" : "idle"} />
            {d ? `Live on ${activeChain.name}` : `Genesis wave · opening soon on ${activeChain.name}`}
          </p>
          <h1 className="text-[42px] font-semibold leading-[1.02] tracking-tightest sm:text-[60px] lg:text-[64px]">
            Summon a Shade.
            <br />
            It holds real <span className="em">HYPE</span>.
          </h1>
          <p className="max-w-[34rem] text-[16px] leading-relaxed text-fg-muted sm:text-[17px]">
            Commit-reveal gacha on Elysium. Each Shade is an ERC-6551 account that holds HYPE and can only be emptied
            by Ascend.
          </p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <Link href="/summon" className="btn-primary btn-lg px-6">
              Summon
            </Link>
            <a href="#protocol" className="text-[15px] text-fg-muted transition-colors hover:text-fg">
              Read the protocol <span aria-hidden>→</span>
            </a>
          </div>
          <p className="font-mono text-xs text-fg-faint">Average return 0.85× · up to 8× on Mythic · 3,333 max supply</p>
        </div>
        <div className="relative z-10">
          <HeroTiles />
          <p className="mt-3 font-mono text-[11px] text-fg-faint">
            Porcelain Shades · 8 trait layers · composed from the onchain seed
          </p>
        </div>
      </section>

      {/* Stats */}
      <section aria-label="Protocol stats">
        <HomeStats />
      </section>

      {/* Flow */}
      <section id="protocol" className="scroll-mt-28">
        <SectionHead index="01" label="Protocol" title={<>How the <span className="em">protocol</span> works</>}>
          Two transactions to summon, one keeper to reveal, and a wallet nobody can empty except by burning the Shade.
        </SectionHead>
        <ol className="grid gap-0 lg:grid-cols-[repeat(5,minmax(0,1fr))]">
          {FLOW.map((f, i) => (
            <li key={f.step} className="flex flex-col lg:flex-row lg:items-stretch">
              <div className="flex min-w-0 flex-1 flex-col gap-2.5 lg:gap-3">
                <div className="panel flex flex-1 flex-col gap-2 p-4 sm:p-5 lg:min-h-[164px]">
                  <span className="flex items-baseline gap-3 lg:flex-col lg:gap-2.5">
                    <span className="font-mono text-[11px] text-fg-faint">0{i + 1}</span>
                    <h3 className="text-[16px] font-medium tracking-tight sm:text-[17px]">{f.step}</h3>
                  </span>
                  <p className="text-[13.5px] leading-relaxed text-fg-muted">{f.body}</p>
                </div>
                <p className="px-1 font-mono text-[11px] leading-relaxed text-fg-faint lg:h-[38px]">{f.meta}</p>
              </div>
              {i < FLOW.length - 1 && (
                <>
                  <div className="hidden w-8 shrink-0 items-start justify-center pt-[76px] lg:flex">
                    <Arrow />
                  </div>
                  <div className="flex h-7 items-center pl-6 lg:hidden" aria-hidden>
                    <span className="h-full w-px bg-line-strong" />
                  </div>
                </>
              )}
            </li>
          ))}
        </ol>
      </section>

      {/* Odds */}
      <section>
        <SectionHead index="02" label="Odds" title={<>Tiers, <span className="em">priced</span> in</>}>
          Average return 0.85× · up to 8× on Mythic. Odds are &ldquo;up to&rdquo;: a tier the free Reserve cannot cover
          is capped to the highest available one, and the cap is locked at commit. This is a game of chance, not an
          investment.
        </SectionHead>
        <div className="panel px-4 py-2 sm:px-6">
          <HomeOdds />
        </div>
      </section>

      {/* Contracts */}
      <section>
        <SectionHead index="03" label="Contracts" title={<>Open source, <span className="em">onchain</span></>}>
          Every value on this site is read from {activeChain.name}. No admin key can move a Shade&rsquo;s HYPE; reveal,
          settle and Ascend can never be paused.
        </SectionHead>
        <div className="panel overflow-x-auto px-4 py-2 sm:px-6">
          <table className="table-data">
            <caption className="sr-only">Deployed contracts on {activeChain.name}</caption>
            <thead>
              <tr>
                <th scope="col">Contract</th>
                <th scope="col" className="hidden md:table-cell">Role</th>
                <th scope="col">Address</th>
                <th scope="col" className="!text-right">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {contracts.map((c) => (
                <tr key={c.name}>
                  <th scope="row" className="font-mono !text-[12px] sm:!text-[13px]">{c.name}</th>
                  <td className="hidden text-[13px] text-fg-muted md:table-cell">{c.role}</td>
                  <td className="font-mono text-[13px]">
                    {c.address ? (
                      <span className="text-fg" title={c.address}>
                        <span className="sm:hidden">
                          {c.address.slice(0, 6)}…{c.address.slice(-4)}
                        </span>
                        <span className="hidden sm:inline">
                          {c.address.slice(0, 10)}…{c.address.slice(-8)}
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-2 text-fg-faint">
                        <StatusDot tone="idle" />
                        <span className="hidden sm:inline">deploying soon</span>
                        <span className="sm:hidden">soon</span>
                      </span>
                    )}
                  </td>
                  <td className="text-right">
                    {c.address && (
                      <span className="inline-flex items-center gap-3 sm:gap-4">
                        <CopyButton value={c.address} label={c.name} />
                        <a
                          className="link-action"
                          href={`${explorer}/address/${c.address}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${c.name} on the explorer`}
                        >
                          <span className="hidden sm:inline">explorer</span> ↗
                        </a>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 flex flex-wrap gap-x-6 gap-y-2 font-mono text-xs text-fg-faint">
          <a className="hover:text-fg" href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
            Open source ↗
          </a>
          <a className="hover:text-fg" href={LICENSE_URL} target="_blank" rel="noopener noreferrer">
            MIT license ↗
          </a>
          <span>Chain id {activeChain.id}</span>
        </p>
      </section>
    </div>
  );
}
