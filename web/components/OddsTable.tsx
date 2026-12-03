import { multLabel, oddsLabel, TIERS, tierValue, type TierAvailability } from "@/lib/tiers";
import { Hype, TierDot } from "./ui";

// A curated preview Shade per tier (index into PROCESSION_SHADES / the /api/sample route).
export const SAMPLE_BY_TIER = [3, 4, 0, 2, 1];

/**
 * One comparison row per tier: probability, wallet multiple, harvest weight, availability now.
 * `tiers` null means the contracts are not live (availability reads "at launch"); `loading`
 * means the cap is still being read.
 */
export function OddsTable({
  tiers,
  loading = false,
  price,
  count = 1,
  caption,
  rich = false,
}: {
  tiers: TierAvailability[] | null;
  loading?: boolean;
  price?: bigint;
  count?: number;
  caption?: string;
  /** Landing page: probability bars, staggered rows and a mini Shade on row hover. */
  rich?: boolean;
}) {
  const rows = tiers ?? TIERS.map((t) => ({ ...t, available: false }));
  return (
    <div className="overflow-x-auto">
      <table className="table-data">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            <th scope="col">Tier</th>
            {rich && (
              <th scope="col" className="hidden w-[34%] md:table-cell">
                Probability
              </th>
            )}
            <th scope="col" className="!text-right">Odds</th>
            <th scope="col" className="!text-right">Wallet</th>
            <th scope="col" className="hidden !text-right sm:table-cell">Weight</th>
            <th scope="col" className="!text-right">{price !== undefined && count > 1 ? `Now · ×${count}` : "Now"}</th>
          </tr>
        </thead>
        <tbody className={rich ? "rv-stagger" : undefined}>
          {rows.map((t, i) => (
            <tr key={t.id} className={rich ? "group hover:!bg-accent/[0.035]" : undefined}>
              <th scope="row">
                <span className="flex items-center gap-2.5">
                  <TierDot tier={t.id} />
                  {t.name}
                  {rich && (
                    <span aria-hidden className="relative -my-2 ml-1 hidden h-8 w-8 lg:inline-block">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`/api/sample/${SAMPLE_BY_TIER[t.id]}`}
                        alt=""
                        width={64}
                        height={64}
                        loading="lazy"
                        className="h-8 w-8 -translate-x-2 scale-75 rounded border border-line opacity-0 transition-all duration-500 ease-expo group-hover:translate-x-0 group-hover:scale-100 group-hover:opacity-100"
                      />
                    </span>
                  )}
                </span>
              </th>
              {rich && (
                <td className="hidden pr-6 md:table-cell">
                  <span className="relative block h-[3px] w-full overflow-hidden rounded-full bg-line">
                    <span
                      className="hairline rv-line absolute inset-y-0 left-0 !h-full rounded-full"
                      style={{
                        width: `${Math.max(1.2, t.oddsBps / 100)}%`,
                        background: `linear-gradient(90deg, ${t.lo}, ${t.color})`,
                        ["--d" as string]: `${200 + i * 90}ms`,
                      }}
                    />
                  </span>
                </td>
              )}
              <td className="num text-fg">
                <span className="hidden text-fg-faint sm:inline">≤ </span>
                {oddsLabel(t.oddsBps)}
              </td>
              <td className="num text-fg">
                {multLabel(t.multBps)}
                {price !== undefined && (
                  <span className="ml-2 hidden text-fg-faint md:inline">
                    <Hype wei={tierValue(price, t.id)} unit={false} decimals={4} />
                  </span>
                )}
              </td>
              <td className="num hidden text-fg-muted sm:table-cell">{t.weight}</td>
              <td className="num text-xs">
                {tiers === null ? (
                  <span className="text-fg-faint">at launch</span>
                ) : loading ? (
                  <span className="text-fg-faint">reading…</span>
                ) : t.available ? (
                  <span className="inline-flex items-center gap-1.5 text-fg">
                    <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-up" />
                    available
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-fg-muted" title="The free Reserve cannot cover this tier right now">
                    <span aria-hidden className="h-1.5 w-1.5 rounded-full border border-fg-faint" />
                    capped<span className="hidden sm:inline"> · Reserve low</span>
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
