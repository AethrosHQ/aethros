import Link from "next/link";
import { LiveStats } from "@/components/LiveStats";
import { Motes } from "@/components/Motes";
import { ShadeArt } from "@/components/ShadeArt";
import { Panel } from "@/components/ui";
import { UrnSprite } from "@/components/UrnSprite";
import { tierInfo } from "@/lib/tiers";

// Curated seeds so the hero always shows the same three Shades, derived and composed exactly like
// minted ones. Bytes 0-7 pick the traits (see lib/traits.ts):
//   Epic       Ichor, Toga, Laser eyes, Bull Horns, Lyre
//   Mythic     Aether, Linen, Diamond eyes, Laurel, Owl Pendant
//   Legendary  Temple, Gilded, Green Candle eyes, Hermes Wings, Hourglass
const SAMPLES: Array<{ seed: `0x${string}`; tier: number; tilt: string }> = [
  { seed: "0x0305040a00ffff015ade0b10e3a92f9c6a14ffe08a3cc2b81e7f80bff6ff0b10", tier: 2, tilt: "-rotate-3 translate-y-8" },
  { seed: "0x21000601060000005ade0b10e3a92f9c6a14ffe08a3cc2b81e7f80bff6ff0b10", tier: 4, tilt: "z-10 scale-110" },
  { seed: "0x0707020800ffff055ade0b10e3a92f9c6a14ffe08a3cc2b81e7f80bff6ff0b10", tier: 3, tilt: "rotate-3 translate-y-8" },
];

const STEPS = [
  {
    n: "I",
    title: "Summon",
    body: "Pay the obol at the Urn. A future block hash draws each Shade's tier, from Common to Mythic, and fills its locked wallet with 0.5× to 8× the price in HYPE.",
  },
  {
    n: "II",
    title: "Harvest",
    body: "Every summon feeds the Harvest pool. Once a day it is shared across all living Shades by tier weight, so a Shade's wallet keeps growing while you hold it.",
  },
  {
    n: "III",
    title: "Ascend",
    body: "When you are ready, burn the Shade. Its soul rises into the Aether and you receive 95% of everything in its wallet. Or sell it whole, wallet included.",
  },
];

export default function Home() {
  return (
    <div className="flex flex-col gap-24">
      <section className="relative grid items-center gap-12 lg:grid-cols-[1.05fr_1fr]">
        <div className="relative z-10 flex flex-col gap-6">
          <p className="label-caps text-ghost">Shades on Elysium · gas in HYPE</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/wordmark.svg" alt="AETHROS" width={285} height={40} className="h-auto w-full max-w-[440px]" />
          <p className="max-w-xl font-display text-2xl leading-snug text-mist sm:text-3xl">
            Summon the souls of fallen traders. Every Shade carries <span className="text-aether">real HYPE</span> in a
            wallet it can never spend.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/summon" className="btn-obol">
              Summon a Shade
            </Link>
            <Link href="/collection" className="btn-ghost">
              See the collection
            </Link>
          </div>
        </div>
        <div className="relative flex min-h-[360px] items-center justify-center">
          <Motes count={20} />
          <div
            aria-hidden
            className="absolute inset-0"
            style={{ background: "radial-gradient(50% 50% at 50% 50%, rgba(127,239,255,0.16), transparent 70%)" }}
          />
          <div className="relative flex items-end justify-center gap-3 sm:gap-5">
            {SAMPLES.map((s, i) => {
              const t = tierInfo(s.tier);
              return (
                <figure key={i} className={`aura aura-${s.tier} transition-transform ${s.tilt}`}>
                  {s.tier >= 3 && <span className={`rays rays-${s.tier}`} aria-hidden />}
                  <div className="p-[3px]" style={{ background: `linear-gradient(135deg, ${t.hi}, ${t.color} 30%, ${t.lo} 55%, ${t.color} 80%, ${t.hi})` }}>
                    <ShadeArt seed={s.seed} tier={s.tier} label={`A sample ${t.name} Shade`} className="w-28 sm:w-44" />
                    <figcaption className="bg-[#0B1020] py-1.5 text-center font-display text-[10px] font-bold uppercase tracking-[0.24em] sm:text-xs" style={{ color: t.color }}>
                      {t.name}
                    </figcaption>
                  </div>
                </figure>
              );
            })}
          </div>
        </div>
      </section>

      <Panel className="px-5 py-6 sm:px-8">
        <LiveStats />
      </Panel>

      <section className="grid items-center gap-10 md:grid-cols-[auto_1fr]">
        <UrnSprite className="mx-auto h-48 w-auto md:h-64" glow />
        <div className="max-w-2xl">
          <p className="label-caps text-obol-light">The lore</p>
          <h2 className="mt-2 text-3xl font-bold sm:text-4xl">The Shades of Elysium</h2>
          <p className="mt-4 leading-relaxed text-mist-muted">
            They were traders once. Liquidated, rugged, rekt, they drifted down to the underworld and stayed there as
            Shades, each still biting on the obol that should have paid Charon for the crossing. The Urn calls them back
            up. Summoned, a Shade climbs toward the Aether, the bright upper air above Elysium, carrying its last fortune
            in a wallet bound to its soul. Nobody can touch that wallet: not the team, not even you, until you let the
            Shade ascend.
          </p>
        </div>
      </section>

      <section>
        <p className="label-caps text-ghost">How it works</p>
        <h2 className="mt-2 text-3xl font-bold sm:text-4xl">Summon. Harvest. Ascend.</h2>
        <ol className="mt-8 grid gap-6 md:grid-cols-3">
          {STEPS.map((s) => (
            <li key={s.n}>
              <Panel as="article" className="h-full p-6">
                <span className="font-display text-4xl font-black text-gold">{s.n}</span>
                <h3 className="mt-3 text-xl font-bold">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-mist-muted">{s.body}</p>
              </Panel>
            </li>
          ))}
        </ol>
        <p className="mt-6 max-w-3xl text-sm text-mist-faint">
          Odds: Common 60% · Rare 25% · Epic 10% · Legendary 4% · Mythic 1%, all &ldquo;up to&rdquo;, since tiers the
          Reserve cannot cover are capped. On average a Shade holds 0.85× its price: this is a game of chance, not an
          investment.
        </p>
      </section>
    </div>
  );
}
