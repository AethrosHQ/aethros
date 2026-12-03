import Link from "next/link";
import { CopyButton } from "@/components/CopyButton";
import { HeroStage } from "@/components/hero/HeroStage";
import { KineticHeadline } from "@/components/hero/KineticHeadline";
import { HomeOdds, HomeStats } from "@/components/HomeLive";
import { HomeChoreo } from "@/components/motion/HomeChoreo";
import { Magnetic } from "@/components/motion/Magnetic";
import { Procession } from "@/components/Procession";
import { ProtocolStory } from "@/components/ProtocolStory";
import { SectionHead, StatusDot } from "@/components/ui";
import { activeChain } from "@/lib/chain";
import { tryDeployment } from "@/lib/contracts";
import { GITHUB_URL, LICENSE_URL, MONTRA_TRADE_URL, TOKEN_ADDRESS } from "@/lib/links";
import { ERC6551_REGISTRY } from "@/lib/protocol";

export default function Home() {
  const d = tryDeployment();
  const contracts: Array<{ name: string; role: string; address: string | null; trade?: string }> = [
    { name: "ShadeNFT", role: "ERC-721 · tier and seed per token · Ascend", address: d?.nft ?? null },
    { name: "SummoningUrn", role: "Commit / reveal · Reserve · tier cap", address: d?.urn ?? null },
    { name: "HarvestPool", role: "Daily harvest · settle · bounty", address: d?.pool ?? null },
    { name: "ShadeAccount", role: "ERC-6551 account implementation", address: d?.accountImpl ?? null },
    { name: "ERC6551Registry", role: "Canonical registry", address: d?.registry ?? ERC6551_REGISTRY },
    { name: "AETHROS token", role: "ERC-20 on Montra", address: TOKEN_ADDRESS, trade: MONTRA_TRADE_URL },
  ];
  const explorer = activeChain.blockExplorers.default.url;

  return (
    <div className="flex flex-col gap-24 sm:gap-36">
      <HomeChoreo />
      {/* Hero */}
      <section className="relative isolate -mt-10 mx-[calc(50%-50vw)] sm:-mt-14">
        <HeroStage />
        <div className="mx-auto flex min-h-[max(800px,calc(100svh-140px))] max-w-page flex-col justify-between gap-10 px-4 pb-12 pt-8 sm:px-6 lg:h-[clamp(680px,calc(100svh-92px),940px)] lg:min-h-0 lg:pb-14 lg:pt-10">
          <div data-hero-copy className="intro flex flex-col items-start gap-4" style={{ ["--d" as string]: "500ms" }}>
            <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface/70 px-3 py-1 font-mono text-[11.5px] text-fg-muted backdrop-blur-sm">
              <StatusDot tone={d ? "live" : "idle"} />
              {d ? `Live on ${activeChain.name}` : `Genesis wave · opening soon on ${activeChain.name}`}
            </p>
            <ul className="hidden flex-col gap-1.5 font-mono text-[11px] uppercase tracking-[0.08em] text-fg-faint lg:flex">
              <li data-decode>ERC-6551 · a wallet in every Shade</li>
              <li data-decode>ArbSys block hash · commit, then reveal</li>
              <li data-decode>Elysium · chain {activeChain.id}</li>
            </ul>
          </div>
          <div className="flex flex-col gap-8 lg:gap-10">
            <div data-hero-copy>
              <KineticHeadline
                className="max-w-[12ch] font-display text-[clamp(56px,9vw,148px)] font-semibold leading-[0.9] tracking-display lg:max-w-none"
                lines={[[{ text: "Summon a Shade." }], [{ text: "It holds real " }, { text: "HYPE", em: true }, { text: "." }]]}
              />
            </div>
            <div data-hero-copy className="grid items-end gap-7 md:grid-cols-[minmax(0,30rem)_auto] md:justify-between">
              <p className="intro text-[16px] leading-relaxed text-fg-muted sm:text-[17px]" style={{ ["--d" as string]: "750ms" }}>
                Commit-reveal gacha on Elysium. Each Shade is an ERC-6551 account that holds HYPE and can only be emptied
                by Ascend.
              </p>
              <div className="intro flex flex-col items-start gap-4 md:items-end" style={{ ["--d" as string]: "880ms" }}>
                <div className="flex flex-wrap items-center gap-x-7 gap-y-3">
                  <Magnetic>
                    <Link href="/summon" className="btn-primary btn-lg beam px-7">
                      Summon a Shade
                      <span aria-hidden>→</span>
                    </Link>
                  </Magnetic>
                  <a href="#protocol" className="u-draw text-[15px] text-fg-muted hover:text-fg">
                    Read the protocol
                  </a>
                </div>
                <p className="font-mono text-xs text-fg-faint">Average return 0.85× · up to 8× on Mythic · 3,333 max supply</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Stats */}
      <section aria-label="Protocol stats">
        <HomeStats />
      </section>

      {/* Procession */}
      <section aria-labelledby="procession-title" className="mx-[calc(50%-50vw)]">
        <div className="mx-auto max-w-page px-4 sm:px-6">
          <SectionHead index="01" label="Shades" title={<span id="procession-title">The <span className="em">procession</span></span>}>
            Porcelain Shades, composed from the onchain seed: eight trait layers, five tiers.{" "}
            <span className="hidden sm:inline">Hover to tilt, click to inspect.</span>
          </SectionHead>
        </div>
        <Procession />
      </section>

      {/* Flow */}
      <section id="protocol" className="scroll-mt-28">
        <ProtocolStory
          head={
            <SectionHead index="02" label="Protocol" title={<>How the <span className="em">protocol</span> works</>}>
              Two transactions to summon, one keeper to reveal, and a wallet nobody can empty except by burning the
              Shade.
            </SectionHead>
          }
        />
        <Link
          href="/points"
          className="rv group mt-10 flex items-center justify-between gap-4 border-y border-line py-4 transition-colors hover:border-line-strong sm:mt-12"
        >
          <span className="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-center sm:gap-5">
            <span className="label shrink-0">Obol Points · Season 1</span>
            <span className="text-[15px] text-fg-muted transition-colors group-hover:text-fg">
              Hold a Shade, earn Obol Points toward the token airdrop
            </span>
          </span>
          <span aria-hidden className="shrink-0 font-mono text-fg-faint transition-transform duration-500 ease-expo group-hover:translate-x-1 group-hover:text-accent">
            →
          </span>
        </Link>
      </section>

      {/* Odds */}
      <section>
        <SectionHead index="03" label="Odds" title={<>Tiers, <span className="em">priced</span> in</>}>
          Average return 0.85× · up to 8× on Mythic. Odds are &ldquo;up to&rdquo;: a tier the free Reserve cannot cover
          is capped to the highest available one, and the cap is locked at commit. This is a game of chance, not an
          investment.
        </SectionHead>
        <div className="rv panel px-4 py-2 sm:px-6">
          <HomeOdds />
        </div>
      </section>

      {/* Contracts */}
      <section>
        <SectionHead index="04" label="Contracts" title={<>Open source, <span className="em">onchain</span></>}>
          Every value on this site is read from {activeChain.name}. No admin key can move a Shade&rsquo;s HYPE; reveal,
          settle and Ascend can never be paused.
        </SectionHead>
        <div className="rv panel overflow-x-auto px-4 py-2 sm:px-6">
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
            <tbody className="rv-stagger">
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
                        {c.trade && (
                          <a className="link-action" href={c.trade} target="_blank" rel="noopener noreferrer">
                            Trade on Montra ↗
                          </a>
                        )}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 flex flex-wrap gap-x-6 gap-y-2 font-mono text-xs text-fg-faint">
          <a className="u-draw hover:text-fg" href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
            Open source ↗
          </a>
          <a className="u-draw hover:text-fg" href={LICENSE_URL} target="_blank" rel="noopener noreferrer">
            MIT license ↗
          </a>
          <span>Chain id {activeChain.id}</span>
          <Link href="/roadmap" className="u-draw text-fg-muted hover:text-fg sm:ml-auto">
            Roadmap →
          </Link>
        </p>
      </section>
    </div>
  );
}
