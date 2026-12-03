import { POINTS_PER_DAY } from "@/lib/points";
import { TIERS } from "@/lib/tiers";
import { SAMPLE_BY_TIER } from "./OddsTable";
import { TierDot } from "./ui";

const MAX = POINTS_PER_DAY[POINTS_PER_DAY.length - 1];

/** Tier → points per Shade per day, in the odds table's visual language (bars, staggered rows, hover Shade). */
export function PointsRateTable() {
  return (
    <div className="overflow-x-auto">
      <table className="table-data">
        <caption className="sr-only">Obol Points per Shade per day, by tier</caption>
        <thead>
          <tr>
            <th scope="col">Tier</th>
            <th scope="col" className="hidden w-[38%] md:table-cell">
              Rate
            </th>
            <th scope="col" className="!text-right">Per day</th>
            <th scope="col" className="!text-right">Per 30 days</th>
          </tr>
        </thead>
        <tbody className="rv-stagger">
          {TIERS.map((t, i) => {
            const rate = POINTS_PER_DAY[t.id];
            return (
              <tr key={t.id} className="group hover:!bg-accent/[0.035]">
                <th scope="row">
                  <span className="flex items-center gap-2.5">
                    <TierDot tier={t.id} />
                    {t.name}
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
                  </span>
                </th>
                <td className="hidden pr-6 md:table-cell">
                  <span className="relative block h-[3px] w-full overflow-hidden rounded-full bg-line">
                    <span
                      className="bar-in absolute inset-y-0 left-0 block h-full rounded-full"
                      style={{
                        width: `${Math.max(2, (rate / MAX) * 100)}%`,
                        background: `linear-gradient(90deg, ${t.lo}, ${t.color})`,
                        ["--d" as string]: `${200 + i * 90}ms`,
                      }}
                    />
                  </span>
                </td>
                <td className="num text-fg">
                  {rate}
                  <span className="ml-1.5 text-fg-faint">/ day</span>
                </td>
                <td className="num text-fg-muted">{(rate * 30).toLocaleString("en-US")}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
