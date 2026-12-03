import { multLabel, oddsLabel, TIERS, tierValue, type TierAvailability } from "@/lib/tiers";
import { Hype, TierDot } from "./ui";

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
}: {
  tiers: TierAvailability[] | null;
  loading?: boolean;
  price?: bigint;
  count?: number;
  caption?: string;
}) {
  const rows = tiers ?? TIERS.map((t) => ({ ...t, available: false }));
  return (
    <div className="overflow-x-auto">
      <table className="table-data">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            <th scope="col">Tier</th>
            <th scope="col" className="!text-right">Odds</th>
            <th scope="col" className="!text-right">Wallet</th>
            <th scope="col" className="hidden !text-right sm:table-cell">Weight</th>
            <th scope="col" className="!text-right">{price !== undefined && count > 1 ? `Now · ×${count}` : "Now"}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.id}>
              <th scope="row">
                <span className="flex items-center gap-2.5">
                  <TierDot tier={t.id} />
                  {t.name}
                </span>
              </th>
              <td className="num text-fg">
                <span className="hidden text-fg-faint sm:inline">≤ </span>
                {oddsLabel(t.oddsBps)}
              </td>
              <td className="num text-fg">
                {multLabel(t.multBps)}
                {price !== undefined && (
                  <span className="ml-2 hidden text-fg-faint md:inline">
                    <Hype wei={tierValue(price, t.id)} unit={false} decimals={2} />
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
