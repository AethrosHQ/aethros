"use client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { parseEventLogs } from "viem";
import { usePublicClient, useReadContract, useSwitchChain } from "wagmi";
import { OddsTable } from "@/components/OddsTable";
import { shadeNumber } from "@/components/ShadeCard";
import { Hype, Meter, Notice, Panel, Skeleton, TierDot, TierTag } from "@/components/ui";
import { UrnReveal, type RevealedShade } from "@/components/UrnReveal";
import { UrnSprite } from "@/components/UrnSprite";
import { summoningUrnAbi } from "@/lib/abi";
import { ARBSYS_ADDRESS, arbSysAbi } from "@/lib/arbsys";
import { activeChain } from "@/lib/chain";
import { useAddresses } from "@/lib/deployment-context";
import { percent } from "@/lib/format";
import {
  txLabel,
  useContractTx,
  RECENT_SUMMONS,
  useNow,
  useRecentSummons,
  useUnrevealedCommits,
  useUrnState,
  useWalletState,
  type UnrevealedCommit,
} from "@/lib/hooks";
import { advanceCursor, type LogCursor } from "@/lib/logs";
import {
  clampCount,
  evLabel,
  expectedValueBps,
  parseStoredPending,
  revealPhase,
  serializePending,
  summonBlock,
  summonBlockMessage,
  type StoredPending,
} from "@/lib/summon";
import { tierAvailability, tierInfo } from "@/lib/tiers";

type PendingCommit = Extract<StoredPending, { kind: "commit" }>;
type PendingTx = Extract<StoredPending, { kind: "tx" }>;

const HASH_WINDOW = 256n;
const storageKey = (addr: string) => `aethros.pending.${addr.toLowerCase()}`;

function savePending(addr: string, p: StoredPending | null) {
  try {
    if (p) window.localStorage.setItem(storageKey(addr), serializePending(p));
    else window.localStorage.removeItem(storageKey(addr));
  } catch {
    // storage unavailable: resuming after a reload just won't work
  }
}

function loadPending(addr: string): StoredPending | null {
  try {
    return parseStoredPending(window.localStorage.getItem(storageKey(addr)));
  } catch {
    return null;
  }
}

/** The commit recorded in a confirmed summon receipt, if any. */
function commitFromReceipt(receipt: { logs: readonly unknown[]; blockNumber: bigint }): PendingCommit | null {
  const [ev] = parseEventLogs({ abi: summoningUrnAbi, eventName: "Committed", logs: receipt.logs as never });
  if (!ev) return null;
  return {
    kind: "commit",
    id: ev.args.id,
    target: ev.args.target,
    count: ev.args.count,
    maxTier: ev.args.maxTier,
    fromBlock: receipt.blockNumber,
  };
}

export function SummonClient() {
  const { urn } = useAddresses();
  const wallet = useWalletState();
  const { state, isLoading, isError } = useUrnState();
  const [count, setCount] = useState(1);
  const [pending, setPending] = useState<StoredPending | null>(null);
  const [revealed, setRevealed] = useState<RevealedShade[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const tx = useContractTx();
  const { switchChain } = useSwitchChain();

  const maxPerTx = state?.maxPerTx ?? 5;
  const n = clampCount(count, maxPerTx);
  const { data: maxTier, isFetching: maxTierFetching } = useReadContract({
    address: urn,
    abi: summoningUrnAbi,
    functionName: "currentMaxTier",
    args: [n],
    query: { refetchInterval: 8_000 },
  });

  // Resume a commit left pending by a reload.
  useEffect(() => {
    if (wallet.address) setPending(loadPending(wallet.address));
  }, [wallet.address]);

  // Bring the urn into view when the summon moves to its next stage.
  const stage = revealed ? "revealed" : pending ? "pending" : "idle";
  useEffect(() => {
    if (stage !== "idle") window.scrollTo({ top: 0, behavior: "smooth" });
  }, [stage]);

  if (isError) return <Notice tone="error">Could not reach Elysium. Check your connection and refresh.</Notice>;
  if (isLoading || !state) return <Skeleton className="h-96" />;

  if (revealed) {
    return (
      <Panel className="p-5 sm:p-8">
        <UrnReveal
          shades={revealed}
          onClose={() => {
            setRevealed(null);
            tx.reset();
          }}
        />
      </Panel>
    );
  }

  const track = (p: StoredPending | null) => {
    if (wallet.address) savePending(wallet.address, p);
    setPending(p);
  };

  if (pending?.kind === "tx") {
    return (
      <ConfirmingPanel
        pendingTx={pending}
        onCommitted={(c) => track(c)}
        onFailed={(msg) => {
          track(null);
          setNotice(msg);
          tx.reset();
        }}
      />
    );
  }

  if (pending) {
    return (
      <PendingPanel
        commit={pending}
        onRevealed={(shades) => {
          track(null);
          setRevealed(shades);
        }}
      />
    );
  }

  const total = state.price * BigInt(n);
  const block = summonBlock(state, n, wallet);
  const tiers = tierAvailability(maxTier);
  const waveLeft = Math.max(0, state.waveCap - Number(state.reserved));
  const ev = maxTier === undefined ? null : expectedValueBps(maxTier);

  async function onSummon() {
    if (maxTier === undefined) return;
    setNotice(null);
    // The tier shown is the floor: if commits land first and lower it, the Urn reverts instead.
    const shownCap = maxTier;
    const count = n;
    const receipt = await tx.run(
      { address: urn, abi: summoningUrnAbi, functionName: "commit", args: [count, shownCap], value: total },
      // Saved as soon as the wallet returns the hash, so a reload before the receipt still finds it.
      { onHash: (hash) => track({ kind: "tx", hash, count, maxTier: shownCap }) },
    );
    if (!receipt) return; // ConfirmingPanel (if a hash was saved) or the error notice takes over
    const c = commitFromReceipt(receipt);
    if (c) track(c);
  }

  const rows: Array<[string, ReactNode]> = [
    ["Price per Shade", <Hype key="p" wei={state.price} />],
    ["Quantity", <span key="q" className="font-mono">× {n}</span>],
    [
      "Tier floor locked",
      maxTier === undefined ? (
        <span key="f" className="font-mono text-fg-faint">reading…</span>
      ) : (
        <TierTag key="f" tier={maxTier} className="!text-fg" />
      ),
    ],
    ["Expected value", <span key="e" className="font-mono">{ev === null ? "≤ 0.85×" : evLabel(ev)}</span>],
  ];

  return (
    <div className="flex flex-col gap-10">
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <Panel className="p-5 sm:p-6">
            <div className="flex items-baseline justify-between gap-4">
              <span className="label">{state.waveCap <= 333 ? "Genesis wave" : "Wave"}</span>
              <span className="font-mono text-sm tabular-nums text-fg">
                {state.reserved.toString()}
                <span className="text-fg-faint"> / {state.waveCap}</span>
              </span>
            </div>
            <div className="mt-4">
              <Meter value={percent(state.reserved, state.waveCap)} label="Wave progress" />
            </div>
            <div className="mt-3 flex flex-wrap justify-between gap-x-6 gap-y-1 font-mono text-[11.5px] text-fg-faint">
              <span>{waveLeft} left in this wave</span>
              <span>max {maxPerTx} per summon</span>
            </div>
          </Panel>

          <Panel className="px-5 pb-3 pt-5 sm:px-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[17px] font-medium tracking-tight">Odds</h2>
              <span className="font-mono text-[11.5px] text-fg-faint">for {n} Shade{n > 1 ? "s" : ""} · cap read every 8 s</span>
            </div>
            <div className="mt-2">
              <OddsTable
                tiers={tierAvailability(maxTier)}
                loading={maxTier === undefined}
                price={state.price}
                count={n}
                caption="Odds per tier, wallet contents, harvest weight and availability for this summon"
              />
            </div>
            <p className="mt-3 text-xs leading-relaxed text-fg-faint">
              Odds are &ldquo;up to&rdquo;: a tier the Reserve cannot cover right now is capped to the highest available one.
            </p>
          </Panel>
        </div>

        <Panel className="order-first flex flex-col lg:order-none lg:sticky lg:top-[120px]">
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5 sm:px-6">
            <span className="text-[15px] font-medium">Summon</span>
            <span className="font-mono text-[11.5px] text-fg-faint">commit → reveal</span>
          </div>
          <div className="flex flex-col gap-5 p-5 sm:p-6">
            <div>
              <span className="label">Quantity</span>
              <div className="mt-2 flex h-12 items-stretch overflow-hidden rounded-md border border-line-strong bg-canvas">
                <button
                  type="button"
                  className="w-12 text-lg text-fg-muted transition-colors hover:bg-raised hover:text-fg disabled:opacity-30 disabled:hover:bg-transparent"
                  onClick={() => setCount(n - 1)}
                  disabled={n <= 1}
                  aria-label="One fewer Shade"
                >
                  −
                </button>
                <output
                  aria-live="polite"
                  aria-label="Number of Shades"
                  className="flex flex-1 items-center justify-center border-x border-line font-mono text-lg tabular-nums text-fg"
                >
                  {n}
                </output>
                <button
                  type="button"
                  className="w-12 text-lg text-fg-muted transition-colors hover:bg-raised hover:text-fg disabled:opacity-30 disabled:hover:bg-transparent"
                  onClick={() => setCount(n + 1)}
                  disabled={n >= maxPerTx}
                  aria-label="One more Shade"
                >
                  +
                </button>
              </div>
              <div className="mt-2 flex gap-1.5" role="group" aria-label="Quick quantity">
                {Array.from({ length: maxPerTx }, (_, i) => i + 1).map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={n === v}
                    onClick={() => setCount(v)}
                    className={`h-7 flex-1 rounded border font-mono text-xs transition-colors ${
                      n === v ? "border-accent/60 text-accent" : "border-line text-fg-faint hover:border-line-strong hover:text-fg-muted"
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>

            <dl className="flex flex-col divide-y divide-line border-y border-line text-[13px]">
              {rows.map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-fg-muted">{k}</dt>
                  <dd className="text-right text-fg">{v}</dd>
                </div>
              ))}
            </dl>

            <div className="flex items-baseline justify-between gap-4">
              <span className="text-[13px] text-fg-muted">Total</span>
              <span className="text-[26px] font-light tracking-tight text-fg">
                <Hype wei={total} />
              </span>
            </div>

            {block?.kind === "wrongChain" ? (
              <button type="button" className="btn-secondary btn-lg w-full" onClick={() => switchChain({ chainId: activeChain.id })}>
                Switch to Elysium
              </button>
            ) : (
              <button
                type="button"
                className="btn-primary btn-lg w-full"
                onClick={onSummon}
                disabled={!!block || tx.busy || maxTier === undefined || maxTierFetching}
              >
                {txLabel(tx.status) ??
                  (maxTier === undefined || maxTierFetching ? "Reading the Reserve…" : `Summon ${n} Shade${n > 1 ? "s" : ""}`)}
              </button>
            )}
            {block && block.kind !== "wrongChain" && <Notice>{summonBlockMessage(block)}</Notice>}
            {notice && <Notice tone="error">{notice}</Notice>}
            {tx.error && <Notice tone="error">{tx.error}</Notice>}
            <p className="text-xs leading-relaxed text-fg-faint">
              85% of the price funds the Reserve that fills Shade wallets, 10% goes to the Harvest pool and 5% to the
              treasury.{" "}
              {ev === null ? (
                "Shades hold up to 0.85× the price on average."
              ) : (
                <>
                  With the current cap (up to {tierInfo(maxTier!).name}) a Shade holds{" "}
                  <span className="text-fg-muted">{evLabel(ev)}</span> the price on average
                  {ev < 8500 ? "; it is 0.85× only when every tier is open" : ""}.
                </>
              )}{" "}
              Your summon locks in the cap shown here, or fails without summoning if another summon lowers it first.
              Results are final: there is no refund or re-roll.
            </p>
          </div>
        </Panel>
      </div>

      {wallet.address && (
        <UnrevealedList
          user={wallet.address}
          onOpen={(c) =>
            track({ kind: "commit", id: c.id, target: c.target, count: c.count, maxTier: c.maxTier, fromBlock: c.fromBlock })
          }
        />
      )}

      <RecentSummons />
    </div>
  );
}

/** The latest reveals across every user. */
function RecentSummons() {
  const { data, isError, isLoading } = useRecentSummons();
  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 className="text-[17px] font-medium tracking-tight">Recent summons</h2>
        <span className="font-mono text-[11.5px] text-fg-faint">all users · latest {RECENT_SUMMONS}</span>
      </div>
      <Panel className="overflow-x-auto px-5 py-1 sm:px-6">
        {isError ? (
          <p className="py-5 text-sm text-fg-muted">Could not load recent summons.</p>
        ) : isLoading || !data ? (
          <p className="py-5 font-mono text-xs text-fg-faint">Reading the chain…</p>
        ) : data.length === 0 ? (
          <p className="py-5 text-sm text-fg-muted">No summons revealed yet.</p>
        ) : (
          <table className="table-data">
            <thead>
              <tr>
                <th scope="col">Summon</th>
                <th scope="col">Tiers</th>
                <th scope="col" className="hidden md:table-cell">Shades</th>
                <th scope="col" className="!text-right">Count</th>
                <th scope="col" className="!text-right">Block</th>
              </tr>
            </thead>
            <tbody>
              {data.map((r) => {
                const best = r.tiers.reduce((m, t) => Math.max(m, t), 0);
                return (
                  <tr key={r.id.toString()}>
                    <th scope="row" className="font-mono !text-[13px]">#{r.id.toString()}</th>
                    <td>
                      <span className="flex items-center gap-1.5" aria-label={r.tiers.map((t) => tierInfo(t).name).join(", ")}>
                        {r.tiers.map((t, i) => (
                          <TierDot key={i} tier={t} />
                        ))}
                        <span className="ml-1.5 hidden font-mono text-[11px] uppercase tracking-[0.06em] text-fg-muted sm:inline">
                          {tierInfo(best).name}
                        </span>
                      </span>
                    </td>
                    <td className="hidden font-mono text-[12.5px] text-fg-muted md:table-cell">{r.tokenIds.map((id) => shadeNumber(id)).join(" ")}</td>
                    <td className="num text-fg">{r.tokenIds.length}</td>
                    <td className="num text-fg-muted">{r.block.toString()}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Panel>
    </section>
  );
}

/** Waits for a submitted summon's receipt (also after a reload), then hands over the commit. */
function ConfirmingPanel({
  pendingTx,
  onCommitted,
  onFailed,
}: {
  pendingTx: PendingTx;
  onCommitted: (c: PendingCommit) => void;
  onFailed: (msg: string) => void;
}) {
  const client = usePublicClient();
  const [slow, setSlow] = useState(false);
  // Latest callbacks without restarting the wait on every parent render.
  const cb = useRef({ onCommitted, onFailed });
  cb.current = { onCommitted, onFailed };

  useEffect(() => {
    if (!client) return;
    const { onCommitted, onFailed } = {
      onCommitted: (c: PendingCommit) => cb.current.onCommitted(c),
      onFailed: (m: string) => cb.current.onFailed(m),
    };
    let stop = false;
    const t = setTimeout(() => setSlow(true), 30_000);
    (async () => {
      for (let attempt = 0; !stop; attempt++) {
        try {
          const receipt = await client.waitForTransactionReceipt({ hash: pendingTx.hash, timeout: 60_000 });
          if (stop) return;
          if (receipt.status !== "success") {
            onFailed("Your summon transaction reverted. No Shade was summoned and the price was not taken.");
            return;
          }
          const c = commitFromReceipt(receipt);
          if (c) onCommitted(c);
          else onFailed("The transaction confirmed but no summon was recorded in it.");
          return;
        } catch {
          // Not found yet or the RPC hiccupped: keep waiting.
          await new Promise((r) => setTimeout(r, Math.min(10_000, 2_000 * (attempt + 1))));
        }
      }
    })();
    return () => {
      stop = true;
      clearTimeout(t);
    };
  }, [client, pendingTx.hash]);

  return (
    <StatusCard label="Sent" title={`Confirming your summon of ${pendingTx.count} Shade${pendingTx.count > 1 ? "s" : ""}`}>
      <p className="text-sm text-fg-muted">
        Tier cap up to <TierTag tier={pendingTx.maxTier} className="!text-fg" />. You can reload this page: the summon is
        tracked by its transaction.
      </p>
      <Steps
        steps={[
          { label: "Transaction sent", meta: `${pendingTx.hash.slice(0, 10)}…${pendingTx.hash.slice(-8)}`, state: "done" },
          { label: "Receipt", meta: "waiting for confirmation", state: "active" },
          { label: "Target block", meta: "set at commit", state: "todo" },
          { label: "Reveal", meta: "by the keeper or anyone", state: "todo" },
        ]}
      />
      <p className="break-all font-mono text-[11px] text-fg-faint">tx {pendingTx.hash}</p>
      {slow && <Notice>Still waiting for the receipt. Elysium may be slow right now.</Notice>}
    </StatusCard>
  );
}

type StepState = "done" | "active" | "todo";

/** Vertical transaction tracker: one mono row per stage. */
function Steps({ steps }: { steps: Array<{ label: string; meta?: string; state: StepState }> }) {
  return (
    <ol className="flex flex-col">
      {steps.map((st, i) => (
        <li key={i} className="relative flex gap-4 pb-5 last:pb-0">
          {i < steps.length - 1 && (
            <span aria-hidden className={`absolute left-[5px] top-4 h-[calc(100%-12px)] w-px ${st.state === "done" ? "bg-accent/50" : "bg-line"}`} />
          )}
          <span
            aria-hidden
            className={`relative mt-1 h-[11px] w-[11px] shrink-0 rounded-full border ${
              st.state === "done"
                ? "border-accent bg-accent"
                : st.state === "active"
                  ? "animate-blink border-accent bg-canvas"
                  : "border-line-strong bg-canvas"
            }`}
          />
          <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
            <span className={`text-sm ${st.state === "todo" ? "text-fg-faint" : "text-fg"}`}>
              {st.label}
              <span className="sr-only">{st.state === "done" ? " (done)" : st.state === "active" ? " (in progress)" : ""}</span>
            </span>
            {st.meta && <span className="font-mono text-[11.5px] text-fg-faint">{st.meta}</span>}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** The card shown while a summon is in flight: a small urn, a title, and the tracker. */
function StatusCard({ label, title, children }: { label: string; title: string; children: ReactNode }) {
  return (
    <Panel className="mx-auto flex max-w-2xl flex-col overflow-hidden">
      <div className="flex items-center gap-4 border-b border-line px-5 py-4 sm:px-7">
        <UrnSprite className="h-10 w-auto shrink-0" />
        <div className="min-w-0">
          <p className="label">{label}</p>
          <h2 className="mt-1 text-[19px] tracking-tight sm:text-[22px]">{title}</h2>
        </div>
      </div>
      <div className="flex flex-col gap-6 p-5 sm:p-7">{children}</div>
    </Panel>
  );
}

/** Summons by this wallet that have not been revealed yet, read from Committed logs. */
function UnrevealedList({ user, onOpen }: { user: `0x${string}`; onOpen: (c: UnrevealedCommit) => void }) {
  const { data, isError } = useUnrevealedCommits(user);
  if (isError || !data || data.length === 0) return null;
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[17px] font-medium tracking-tight">Your unrevealed summons</h2>
        <span className="font-mono text-[11.5px] text-fg-faint">{data.length} open</span>
      </div>
      <Panel className="px-5 sm:px-6">
        <ul className="flex flex-col divide-y divide-line">
          {data.map((c) => (
            <UnrevealedRow key={c.id.toString()} commit={c} onOpen={onOpen} />
          ))}
        </ul>
      </Panel>
      <p className="mt-3 text-xs leading-relaxed text-fg-faint">
        Anyone can reveal a summon once its target block has passed; the outcome is already fixed. After 256 blocks the
        hash is gone and every Shade in it becomes Common.
      </p>
    </section>
  );
}

function UnrevealedRow({ commit, onOpen }: { commit: UnrevealedCommit; onOpen: (c: UnrevealedCommit) => void }) {
  const { urn } = useAddresses();
  const wallet = useWalletState();
  const tx = useContractTx();
  const label =
    commit.status === "waiting"
      ? `Waiting for block ${commit.target.toString()}`
      : commit.status === "expired"
        ? "Expired: reveals as Common"
        : "Ready to reveal";
  return (
    <li className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col gap-1 text-sm">
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-mono text-fg">Summon #{commit.id.toString()}</span>
          <span className="font-mono text-xs text-fg-muted">
            {commit.count} Shade{commit.count > 1 ? "s" : ""}
          </span>
          <span className="flex items-center gap-1.5 font-mono text-xs text-fg-muted">
            up to <TierTag tier={commit.maxTier} />
          </span>
        </span>
        <span className={`font-mono text-xs ${commit.status === "expired" ? "text-[#FFA198]" : commit.status === "ready" ? "text-up" : "text-fg-faint"}`}>
          {label}
        </span>
      </div>
      <div className="flex flex-col items-stretch gap-1 sm:items-end">
        <button
          type="button"
          className="btn-secondary"
          disabled={commit.status === "waiting" || tx.busy || !wallet.rightChain}
          onClick={async () => {
            const r = await tx.run({ address: urn, abi: summoningUrnAbi, functionName: "reveal", args: [commit.id] });
            if (r) onOpen(commit); // the summon view picks up the Revealed event and shows the result
          }}
        >
          {txLabel(tx.status) ?? "Reveal"}
        </button>
        {tx.error && <span className="text-xs text-[#FFA198]">{tx.error}</span>}
      </div>
    </li>
  );
}

function PendingPanel({ commit, onRevealed }: { commit: PendingCommit; onRevealed: (s: RevealedShade[]) => void }) {
  const { urn } = useAddresses();
  const client = usePublicClient();
  const wallet = useWalletState();
  const tx = useContractTx();
  const now = useNow(1000);
  const [revealableSince, setRevealableSince] = useState<number | null>(null);
  const [waitingSince] = useState(() => Date.now());
  const done = useRef(false);

  const { data } = useQuery({
    queryKey: ["commit", urn, commit.id.toString()],
    enabled: !!client,
    refetchInterval: 2_000,
    queryFn: async () => {
      const [c, arbBlock] = await Promise.all([
        client!.readContract({ address: urn, abi: summoningUrnAbi, functionName: "commits", args: [commit.id] }),
        client!.readContract({ address: ARBSYS_ADDRESS, abi: arbSysAbi, functionName: "arbBlockNumber" }).catch(() => null),
      ]);
      const revealed = c[5];
      let revealable = false;
      if (!revealed) {
        try {
          await client!.simulateContract({ address: urn, abi: summoningUrnAbi, functionName: "reveal", args: [commit.id], account: wallet.address });
          revealable = true;
        } catch {
          revealable = false;
        }
      }
      return { revealed, revealable, arbBlock };
    },
  });

  useEffect(() => {
    if (data?.revealable && revealableSince === null) setRevealableSince(Date.now());
  }, [data?.revealable, revealableSince]);

  // Once revealed (by the keeper or by us), read the minted ids and tiers from the Revealed event.
  useEffect(() => {
    if (!data?.revealed || done.current || !client) return;
    done.current = true;
    (async () => {
      // Chunked from the commit block (a reload may resume an old commit), resuming on retries.
      let cursor: LogCursor<RevealedShade[]> | undefined;
      for (let attempt = 0; attempt < 5; attempt++) {
        const latest = await client.getBlockNumber();
        cursor = await advanceCursor(cursor, commit.fromBlock, latest, async (fromBlock, toBlock) => {
          const logs = await client.getContractEvents({
            address: urn,
            abi: summoningUrnAbi,
            eventName: "Revealed",
            args: { id: commit.id },
            fromBlock,
            toBlock,
            strict: true,
          });
          return logs.map((ev) => ev.args.tokenIds.map((id, i) => ({ id, tier: Number(ev.args.tiers[i]) })));
        });
        const shades = cursor.items[0];
        if (shades) {
          onRevealed(shades);
          return;
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
      done.current = false;
    })().catch(() => {
      done.current = false;
    });
  }, [data?.revealed, client, urn, commit.id, commit.fromBlock, onRevealed]);

  const phase = revealPhase(!!data?.revealed, revealableSince, now ?? Date.now());
  const arb = data?.arbBlock ?? null;
  const nearExpiry = arb !== null && !data?.revealed && arb > commit.target + HASH_WINDOW - 60n;
  const slowBlocks = phase === "waiting-block" && (now ?? 0) - waitingSince > 20_000;

  const blockMeta =
    arb !== null ? `current ${arb.toString()} · target ${commit.target.toString()}` : `target ${commit.target.toString()}`;

  return (
    <StatusCard label="In flight" title={`Summoning ${commit.count} Shade${commit.count > 1 ? "s" : ""}`}>
      <div className="flex flex-col gap-2 text-sm text-fg-muted">
        <p>
          Tier cap locked at commit: up to <TierTag tier={commit.maxTier} className="!text-fg" />.
        </p>
        <p>
          Your tiers come from the hash of block {commit.target.toString()}. Nobody can change them now, including
          whoever sends the reveal.
        </p>
      </div>
      <Steps
        steps={[
          { label: `Summon #${commit.id} committed`, meta: `from block ${commit.fromBlock.toString()}`, state: "done" },
          { label: `Target block ${commit.target}`, meta: blockMeta, state: phase === "waiting-block" ? "active" : "done" },
          {
            label: "Reveal",
            meta: phase === "waiting-keeper" ? "the keeper is revealing" : phase === "fallback" ? "keeper late · anyone can reveal" : undefined,
            state: phase === "revealed" ? "done" : phase === "waiting-block" ? "todo" : "active",
          },
        ]}
      />
      <p className="sr-only" aria-live="polite">
        {arb !== null ? `Current block ${arb.toString()}, target ${commit.target.toString()}` : "Reading the chain"}
        {phase === "waiting-keeper" && ", the keeper is revealing"}
      </p>

      {slowBlocks && (
        <Notice>
          Waiting for block {commit.target.toString()}. Elysium only makes blocks when transactions arrive; the keeper
          nudges it. This can take a moment.
        </Notice>
      )}
      {nearExpiry && (
        <Notice tone="error">Reveal soon: after 256 blocks the block hash is gone and every Shade in this summon becomes Common.</Notice>
      )}
      {phase === "fallback" && (
        <div className="flex flex-col gap-3">
          <Notice>The keeper is late. Anyone can reveal; the outcome is already fixed.</Notice>
          <button
            type="button"
            className="btn-primary btn-lg"
            disabled={tx.busy || !wallet.rightChain}
            onClick={() => tx.run({ address: urn, abi: summoningUrnAbi, functionName: "reveal", args: [commit.id] })}
          >
            {txLabel(tx.status) ?? "Reveal now"}
          </button>
          {tx.error && <Notice tone="error">{tx.error}</Notice>}
        </div>
      )}
    </StatusCard>
  );
}
