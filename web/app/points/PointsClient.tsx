"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CountUp } from "@/components/motion/CountUp";
import { Odometer } from "@/components/motion/Odometer";
import { shadeNumber, ShadeThumb } from "@/components/ShadeCard";
import { Figure, Notice, Panel, Skeleton, StatusDot, TierTag } from "@/components/ui";
import { WalletButton } from "@/components/WalletButton";
import { shortAddress } from "@/lib/format";
import { useWalletState } from "@/lib/hooks";
import { X_URL } from "@/lib/links";
import { easeOutExpo } from "@/lib/motion";
import { formatPoints, formatSpan, formatUtc, projectPoints, type PointsAccount } from "@/lib/points";
import { usePointsAccount, usePointsBoard } from "@/lib/use-points";

const fmtInt = (v: bigint) => v.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const fmtPoints = (v: bigint) => formatPoints(v);
const dateTime = (s: number) => new Date(s * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const dateOnly = (s: number) => new Date(s * 1000).toLocaleDateString(undefined, { dateStyle: "medium" });

/** Seconds of client time, ticking once a second; null until mounted so SSR and hydration agree. */
function useNowSeconds(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now() / 1000);
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** Hero aside: when Season 1 ends. Not announced, counting down, or closed. */
export function SnapshotStatus({ snapshot, deployed }: { snapshot: number | null; deployed: boolean }) {
  const wall = useNowSeconds();
  // Points stop by chain time: when the server's reading is ahead of this clock, follow it.
  const { data: board, dataUpdatedAt } = usePointsBoard(deployed && snapshot !== null);
  const skew = board?.launched && dataUpdatedAt ? Math.max(0, board.asOf - dataUpdatedAt / 1000) : 0;
  const now = wall === null ? null : wall + skew;
  if (snapshot === null) {
    return (
      <div className="flex min-w-[220px] flex-col gap-2 border-l border-line pl-5">
        <span className="label">Snapshot</span>
        <span className="text-[15px] text-fg">
          Snapshot date announced on{" "}
          <a href={X_URL} target="_blank" rel="noopener noreferrer" className="u-draw text-accent">
            X
          </a>
        </span>
        <span className="inline-flex items-center gap-2 font-mono text-[11px] text-fg-faint">
          <StatusDot tone={deployed ? "live" : "idle"} />
          {deployed ? "points keep accruing" : "accrual starts at the first summon"}
        </span>
      </div>
    );
  }
  const closed = (board?.launched && board.closed) || (now !== null && now >= snapshot);
  return (
    <div className="flex min-w-[220px] flex-col gap-2 border-l border-line pl-5">
      <span className="label">{closed ? "Season 1" : "Season 1 ends in"}</span>
      <span className="font-mono text-[26px] font-light leading-none tracking-tight tabular-nums text-fg sm:text-[30px]">
        {now === null ? "--:--:--" : closed ? "Closed" : formatSpan(snapshot - now)}
      </span>
      <span className="font-mono text-[11px] text-fg-faint">
        {closed ? "Season 1 closed · " : "snapshot "}
        {formatUtc(snapshot)}
      </span>
    </div>
  );
}

/**
 * The connected wallet's points: counts up from zero on first view, then ticks every second from
 * the server reading at `ratePerDay` (stopping at the snapshot). The last four digits roll.
 */
function LivePoints({ raw, rate, asOf, snapshot }: { raw: bigint; rate: number; asOf: number; snapshot: number | null }) {
  const [value, setValue] = useState(raw);
  const intro = useRef(true);

  useEffect(() => {
    const received = performance.now();
    const live = () => projectPoints(raw, rate, asOf, (performance.now() - received) / 1000, snapshot);
    let raf = 0;
    let timer: ReturnType<typeof setInterval> | undefined;
    const startTicking = () => {
      setValue(live());
      timer = setInterval(() => setValue(live()), 1000);
    };
    const motion = document.documentElement.classList.contains("motion");
    if (!intro.current || !motion || raw === 0n) {
      intro.current = false;
      startTicking();
      return () => clearInterval(timer);
    }
    intro.current = false;
    setValue(0n);
    const start = performance.now();
    const frame = (t: number) => {
      const p = Math.min(1, (t - start) / 1600);
      const target = live();
      setValue((target * BigInt(Math.round(easeOutExpo(p) * 1_000_000))) / 1_000_000n);
      if (p < 1) raf = requestAnimationFrame(frame);
      else startTicking();
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(timer);
    };
  }, [raw, rate, asOf, snapshot]);

  const full = formatPoints(value, true, 6);
  const head = full.slice(0, -4);
  const tail = full.slice(-4);
  return (
    <span className="inline-flex items-baseline">
      <span className="sr-only">{formatPoints(raw)} points</span>
      <span aria-hidden>{head}</span>
      <span aria-hidden className="ml-0.5 text-[0.34em] tracking-normal text-fg-faint">
        <Odometer value={tail} />
      </span>
    </span>
  );
}

/** "Your points" panel for the connected wallet. */
export function YourPoints({ snapshot }: { snapshot: number | null }) {
  const wallet = useWalletState();
  const { data, isError, isLoading } = usePointsAccount(wallet.address);

  if (!wallet.connected) {
    return (
      <Panel className="flex flex-col items-center gap-5 px-6 py-14 text-center">
        <p className="label">Your points</p>
        <p className="max-w-md text-fg-muted">Connect wallet to see your points, your rank and what each Shade has earned.</p>
        <WalletButton size="lg" />
      </Panel>
    );
  }
  if (isError) return <Notice tone="error">Could not read your points. Try again in a minute.</Notice>;
  if (isLoading || !data) return <Skeleton className="h-72" />;
  if (!data.launched) return null;
  return <AccountPanel a={data} snapshot={snapshot} />;
}

function AccountPanel({ a, snapshot }: { a: Extract<PointsAccount, { launched: true }>; snapshot: number | null }) {
  const raw = BigInt(a.pointsRaw);
  const held = a.shades.filter((s) => s.held).length;
  const closed = snapshot !== null && a.asOf >= snapshot;
  return (
    <section aria-labelledby="your-points" className="flex flex-col gap-6">
      <Panel className="grid gap-px overflow-hidden bg-line lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex flex-col justify-between gap-8 bg-surface p-6 sm:p-8">
          <div className="flex items-center justify-between gap-4">
            <h2 id="your-points" className="label">
              Your points
            </h2>
            <span className="font-mono text-[11.5px] text-fg-faint">{shortAddress(a.address)}</span>
          </div>
          <p className="font-mono text-[54px] font-light leading-none tracking-[-0.04em] text-fg tabular-nums sm:text-[92px]">
            <LivePoints raw={raw} rate={a.ratePerDay} asOf={a.asOf} snapshot={snapshot} />
          </p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 font-mono text-[12px]">
            <span className="inline-flex items-center gap-2 text-fg">
              <StatusDot tone={a.ratePerDay > 0 ? "live" : "idle"} />+{a.ratePerDay.toLocaleString("en-US")}
              <span className="text-fg-faint">/ day</span>
            </span>
            <span className="text-fg-faint">
              {closed ? "Season 1 closed" : a.ratePerDay > 0 ? "ticking every second" : "hold a Shade to start earning"}
            </span>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-px bg-line lg:grid-cols-1">
          <div className="flex flex-col justify-center gap-2 bg-surface p-6 sm:p-8">
            <dt className="label">Rank</dt>
            <dd className="font-mono text-[34px] font-light leading-none tracking-tight tabular-nums text-fg sm:text-[42px]">
              {a.rank === null ? "—" : <>#{a.rank.toLocaleString("en-US")}</>}
            </dd>
            <dd className="font-mono text-[11.5px] text-fg-faint">
              {a.rank === null ? "not ranked yet" : `of ${a.holders.toLocaleString("en-US")} holders`}
            </dd>
          </div>
          <div className="flex flex-col justify-center gap-2 bg-surface p-6 sm:p-8">
            <dt className="label">Shades held</dt>
            <dd className="font-mono text-[34px] font-light leading-none tracking-tight tabular-nums text-fg sm:text-[42px]">{held}</dd>
            <dd className="font-mono text-[11.5px] text-fg-faint">
              {a.shades.length > held ? `${a.shades.length - held} held before` : "every Shade counts by tier"}
            </dd>
          </div>
        </dl>
      </Panel>

      {a.shades.length === 0 ? (
        <Notice>
          No Shades on this address yet.{" "}
          <Link href="/summon" className="text-fg underline-offset-4 hover:underline">
            Summon one
          </Link>{" "}
          to start earning.
        </Notice>
      ) : (
        <Panel className="overflow-x-auto px-5 py-1 sm:px-6">
          <table className="table-data">
            <caption className="sr-only">Points earned by each Shade this address has held</caption>
            <thead>
              <tr>
                <th scope="col">Shade</th>
                <th scope="col" className="hidden sm:table-cell">Tier</th>
                <th scope="col">Held since</th>
                <th scope="col" className="!text-right">Points</th>
              </tr>
            </thead>
            <tbody className="rv-stagger">
              {a.shades.map((s) => (
                <tr key={s.id} className={s.held ? undefined : "opacity-55"}>
                  <th scope="row">
                    <span className="flex items-center gap-3">
                      <ShadeThumb id={s.id} tier={s.tier} className="w-9 shrink-0 rounded border border-line" />
                      <span className="flex flex-col gap-1">
                        <span className="font-mono text-[13px]">{shadeNumber(s.id)}</span>
                        <TierTag tier={s.tier} className="!text-[10px] sm:hidden" />
                      </span>
                    </span>
                  </th>
                  <td className="hidden sm:table-cell">
                    <TierTag tier={s.tier} />
                  </td>
                  <td className="font-mono text-[12.5px] text-fg-muted">
                    <span className="hidden sm:inline">{dateTime(s.heldSince)}</span>
                    <span className="sm:hidden">{dateOnly(s.heldSince)}</span>
                    {!s.held && (
                      <span className="block text-[11px] text-fg-faint sm:ml-2 sm:inline">
                        <span className="hidden sm:inline">· </span>no longer held
                      </span>
                    )}
                  </td>
                  <td className="num text-fg">{formatPoints(BigInt(s.pointsRaw))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
    </section>
  );
}

/** Season figures and the top 100. Hidden until the first summon so no empty board is shown. */
export function PointsBoardSection() {
  const wallet = useWalletState();
  const { data: b, isError, isLoading } = usePointsBoard();
  const { data: me } = usePointsAccount(wallet.address);

  if (isError) return <Notice tone="error">Could not read the leaderboard. Try again in a minute.</Notice>;
  if (isLoading || !b) return <Skeleton className="h-96" />;
  if (!b.launched) return null;
  if (b.top.length === 0) {
    return (
      <Panel className="flex flex-col items-start gap-3 p-6 sm:p-8">
        <span className="inline-flex items-center gap-2 font-mono text-[11.5px] text-fg-muted">
          <StatusDot tone="idle" />
          Season 1 · waiting for the first Shade
        </span>
        <p className="text-[22px] font-medium tracking-tight">Points start with the first summon.</p>
      </Panel>
    );
  }

  const mine = wallet.address?.toLowerCase();
  const meRow = me && me.launched && me.rank !== null && me.rank > b.top.length ? me : null;

  return (
    <section aria-labelledby="board-title" className="flex flex-col gap-6">
      <div>
        <p className="label mb-4" data-decode>
          <span className="text-fg-muted">03</span> / Leaderboard
        </p>
        <h2 id="board-title" className="text-[24px] leading-tight tracking-display sm:text-[30px]">
          The <span className="em">long</span> holders
        </h2>
      </div>
      <dl className="cells rv-stagger grid-cols-2 lg:grid-cols-4">
        <Figure label="Points earned" hint="all holders, Season 1">
          <CountUp to={BigInt(b.totalPointsRaw)} format={fmtPoints} />
        </Figure>
        <Figure label="Holders" hint="addresses with points">
          <CountUp to={BigInt(b.holders)} format={fmtInt} />
        </Figure>
        <Figure label="Points per day" hint="all Shades held right now">
          <CountUp to={BigInt(b.totalRatePerDay)} format={fmtInt} />
        </Figure>
        <Figure label="Season started" hint={b.startedAt === null ? "at the first summon" : "first summon revealed"}>
          <span className="text-[20px] sm:text-[24px]">{b.startedAt === null ? "—" : formatUtc(b.startedAt).split(",")[0]}</span>
        </Figure>
      </dl>

      <div>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[17px] font-medium tracking-tight">Top {Math.min(100, b.top.length)}</h3>
          <span className="font-mono text-[11.5px] text-fg-faint">
            points desc, ties by address · block {Number(b.updatedAtBlock).toLocaleString("en-US")} · updated every minute
          </span>
        </div>
        <Panel className="overflow-x-auto px-5 py-1 sm:px-6">
          <table className="table-data">
            <caption className="sr-only">Top holders by Obol Points</caption>
            <thead>
              <tr>
                <th scope="col" className="w-10 sm:w-12">#</th>
                <th scope="col">Holder</th>
                <th scope="col" className="hidden !text-right sm:table-cell">Shades</th>
                <th scope="col" className="!text-right">
                  <span className="sm:hidden">/ day</span>
                  <span className="hidden sm:inline">Rate / day</span>
                </th>
                <th scope="col" className="!text-right">Points</th>
              </tr>
            </thead>
            <tbody className="rv-stagger">
              {b.top.map((r, i) => {
                const you = r.address === mine;
                return (
                  <tr key={r.address} className={you ? "!bg-accent/[0.06]" : undefined} aria-current={you ? "true" : undefined}>
                    <td className={`font-mono text-[12.5px] ${you ? "text-accent" : "text-fg-faint"}`}>{String(i + 1).padStart(2, "0")}</td>
                    <th scope="row" className="font-mono !text-[13px]" title={r.address}>
                      <span className={you ? "text-accent" : "text-fg"}>{shortAddress(r.address)}</span>
                      {you && <span className="ml-2 hidden rounded sm:inline-block border border-accent/40 px-1.5 py-px text-[10px] uppercase tracking-[0.08em] text-accent">you</span>}
                    </th>
                    <td className="num hidden text-fg-muted sm:table-cell">{r.shades}</td>
                    <td className="num text-fg-muted">+{r.ratePerDay.toLocaleString("en-US")}</td>
                    <td className="num text-fg">{formatPoints(BigInt(r.pointsRaw))}</td>
                  </tr>
                );
              })}
              {meRow && (
                <tr className="!bg-accent/[0.06]" aria-current="true">
                  <td className="font-mono text-[12.5px] text-accent">{meRow.rank}</td>
                  <th scope="row" className="font-mono !text-[13px]" title={meRow.address}>
                    <span className="text-accent">{shortAddress(meRow.address)}</span>
                    <span className="ml-2 rounded border border-accent/40 px-1.5 py-px text-[10px] uppercase tracking-[0.08em] text-accent">you</span>
                  </th>
                  <td className="num hidden text-fg-muted sm:table-cell">{meRow.shades.filter((s) => s.held).length}</td>
                  <td className="num text-fg-muted">+{meRow.ratePerDay.toLocaleString("en-US")}</td>
                  <td className="num text-fg">{formatPoints(BigInt(meRow.pointsRaw))}</td>
                </tr>
              )}
            </tbody>
          </table>
        </Panel>
      </div>
    </section>
  );
}
