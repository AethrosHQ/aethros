"use client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { parseEventLogs } from "viem";
import { usePublicClient, useReadContract, useSwitchChain } from "wagmi";
import { Motes } from "@/components/Motes";
import { Hype, Meter, Notice, Panel } from "@/components/ui";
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
  useNow,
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
import { multLabel, oddsLabel, tierAvailability, tierInfo, tierValue } from "@/lib/tiers";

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
  if (isLoading || !state) return <div className="h-96 animate-pulse bg-night-900/40" aria-busy="true" />;

  if (revealed) {
    return (
      <Panel className="p-2 sm:p-6">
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

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.15fr]">
      <Panel className="relative flex min-h-[360px] flex-col items-center justify-center overflow-hidden p-8">
        <Motes count={14} />
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-2/3"
          style={{ background: "radial-gradient(60% 50% at 50% 100%, rgba(127,239,255,0.18), transparent 70%)" }}
          aria-hidden
        />
        <UrnSprite className="relative h-64 w-auto animate-float sm:h-80" glow />
        <div className="relative mt-6 w-full max-w-xs">
          <div className="mb-2 flex justify-between text-xs">
            <span className="label-pixel">{state.waveCap <= 333 ? "Genesis wave" : "Wave"}</span>
            <span className="tabular text-mist-muted">
              {state.reserved.toString()} / {state.waveCap}
            </span>
          </div>
          <Meter value={percent(state.reserved, state.waveCap)} label="Wave progress" />
          <p className="mt-2 text-center text-xs text-mist-faint">{waveLeft} Shades left in this wave</p>
        </div>
      </Panel>

      <Panel className="flex flex-col gap-6 p-5 sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="label-pixel">Price per Shade</span>
            <p className="mt-1 font-display text-3xl font-bold">
              <Hype wei={state.price} />
            </p>
          </div>
          <fieldset>
            <legend className="label-pixel mb-2">How many</legend>
            <div className="flex items-center gap-1" role="radiogroup" aria-label="Number of Shades">
              {Array.from({ length: maxPerTx }, (_, i) => i + 1).map((v) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={n === v}
                  onClick={() => setCount(v)}
                  className={`h-11 w-11 font-display text-lg font-bold transition px-corners [--step:3px] ${
                    n === v ? "bg-obol text-abyss shadow-[0_0_18px_rgba(246,211,107,0.45)]" : "bg-night-800 text-mist-muted hover:bg-night-700 hover:text-mist"
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
          </fieldset>
        </div>

        <div>
          <table className="w-full text-sm">
            <caption className="mb-2 text-left text-xs text-mist-faint">
              Odds are &ldquo;up to&rdquo;: a tier the Reserve cannot cover right now is capped to the highest available one.
            </caption>
            <thead>
              <tr className="label-pixel text-left">
                <th scope="col" className="py-2 font-normal">Tier</th>
                <th scope="col" className="py-2 text-right font-normal">Odds</th>
                <th scope="col" className="py-2 text-right font-normal">Wallet</th>
                <th scope="col" className="hidden py-2 text-right font-normal sm:table-cell">Weight</th>
                <th scope="col" className="py-2 pl-3 text-right font-normal">For {n}</th>
              </tr>
            </thead>
            <tbody>
              {tiers.map((t) => (
                <tr key={t.id} className="border-t border-night-line/70">
                  <th scope="row" className="py-2.5 text-left font-display font-semibold" style={{ color: t.color }}>
                    {t.name}
                  </th>
                  <td className="tabular whitespace-nowrap py-2.5 pl-2 text-right text-mist">up to {oddsLabel(t.oddsBps)}</td>
                  <td className="py-2.5 text-right text-mist-muted">
                    <Hype wei={tierValue(state.price, t.id)} /> <span className="hidden text-mist-faint sm:inline">({multLabel(t.multBps)})</span>
                  </td>
                  <td className="tabular hidden py-2.5 text-right text-mist-muted sm:table-cell">{t.weight}</td>
                  <td className="max-w-[9rem] py-2.5 pl-3 text-right text-xs leading-snug">
                    {maxTier === undefined ? (
                      <span className="text-mist-faint">…</span>
                    ) : t.available ? (
                      <span className="text-ghost">available</span>
                    ) : (
                      <span className="text-obol-light">temporarily unavailable — Reserve too low</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-3 border-t border-night-line pt-5">
          <div className="flex items-baseline justify-between">
            <span className="text-mist-muted">Total</span>
            <span className="font-display text-2xl font-bold text-gold">
              <Hype wei={total} />
            </span>
          </div>
          {block?.kind === "wrongChain" ? (
            <button type="button" className="btn-ghost w-full" onClick={() => switchChain({ chainId: activeChain.id })}>
              Switch to Elysium
            </button>
          ) : (
            <button
              type="button"
              className="btn-obol w-full !py-4 !text-base"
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
          <p className="text-xs leading-relaxed text-mist-faint">
            85% of the price funds the Reserve that fills Shade wallets, 10% goes to the Harvest pool and 5% to the
            treasury.{" "}
            {ev === null ? (
              "Shades hold up to 0.85× the price on average."
            ) : (
              <>
                With the current cap (up to {tierInfo(maxTier!).name}) a Shade holds{" "}
                <span className="text-mist">{evLabel(ev)}</span> the price on average
                {ev < 8500 ? "; it is 0.85× only when every tier is open" : ""}.
              </>
            )}{" "}
            Your summon locks in the cap shown here, or fails without summoning if another summon lowers it first.
            Results are final: there is no refund or re-roll.
          </p>
        </div>
      </Panel>

      {wallet.address && (
        <UnrevealedList
          user={wallet.address}
          onOpen={(c) =>
            track({ kind: "commit", id: c.id, target: c.target, count: c.count, maxTier: c.maxTier, fromBlock: c.fromBlock })
          }
        />
      )}
    </div>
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
    <Panel className="relative mx-auto flex max-w-2xl flex-col items-center gap-6 overflow-hidden p-6 text-center sm:p-10">
      <Motes count={10} />
      <UrnSprite className="h-44 w-auto" glow />
      <div>
        <p className="label-pixel text-ghost">Sent</p>
        <h2 className="mt-2 text-2xl font-bold sm:text-3xl">
          Confirming your summon of {pendingTx.count} Shade{pendingTx.count > 1 ? "s" : ""}
        </h2>
        <p className="mt-2 text-sm text-mist-muted">
          Tier cap up to {tierInfo(pendingTx.maxTier).name}. You can reload this page: the summon is tracked by its
          transaction.
        </p>
      </div>
      <p className="tabular break-all text-xs text-mist-faint">tx {pendingTx.hash}</p>
      {slow && <Notice>Still waiting for the receipt. Elysium may be slow right now.</Notice>}
    </Panel>
  );
}

/** Summons by this wallet that have not been revealed yet, read from Committed logs. */
function UnrevealedList({ user, onOpen }: { user: `0x${string}`; onOpen: (c: UnrevealedCommit) => void }) {
  const { data, isError } = useUnrevealedCommits(user);
  if (isError || !data || data.length === 0) return null;
  return (
    <Panel className="flex flex-col gap-4 p-5 sm:p-6 lg:col-span-2">
      <div>
        <h2 className="font-display text-xl font-bold">Your unrevealed summons</h2>
        <p className="mt-1 text-xs text-mist-faint">
          Anyone can reveal a summon once its target block has passed; the outcome is already fixed. After 256 blocks the
          hash is gone and every Shade in it becomes Common.
        </p>
      </div>
      <ul className="flex flex-col divide-y divide-night-line/70">
        {data.map((c) => (
          <UnrevealedRow key={c.id.toString()} commit={c} onOpen={onOpen} />
        ))}
      </ul>
    </Panel>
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
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="text-sm">
        <span className="font-display font-semibold">Summon #{commit.id.toString()}</span>
        <span className="text-mist-muted">
          {" "}
          · {commit.count} Shade{commit.count > 1 ? "s" : ""} · up to {tierInfo(commit.maxTier).name}
        </span>
        <span className={`block text-xs ${commit.status === "expired" ? "text-obol-light" : "text-mist-faint"}`}>{label}</span>
      </div>
      <div className="flex flex-col items-stretch gap-1 sm:items-end">
        <button
          type="button"
          className="btn-ghost"
          disabled={commit.status === "waiting" || tx.busy || !wallet.rightChain}
          onClick={async () => {
            const r = await tx.run({ address: urn, abi: summoningUrnAbi, functionName: "reveal", args: [commit.id] });
            if (r) onOpen(commit); // the summon view picks up the Revealed event and shows the result
          }}
        >
          {txLabel(tx.status) ?? "Reveal"}
        </button>
        {tx.error && <span className="text-xs text-red-200">{tx.error}</span>}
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

  const steps = [
    { label: `Summon #${commit.id} committed`, done: true },
    { label: `Target block ${commit.target}`, done: phase !== "waiting-block" },
    { label: "Reveal", done: phase === "revealed" },
  ];

  return (
    <Panel className="relative mx-auto flex max-w-2xl flex-col items-center gap-6 overflow-hidden p-6 text-center sm:p-10">
      <Motes count={16} />
      <UrnSprite className="urn-shake h-44 w-auto [animation-duration:0.6s]" glow />
      <div>
        <p className="label-pixel text-ghost">The Urn stirs</p>
        <h2 className="mt-2 text-2xl font-bold sm:text-3xl">
          Summoning {commit.count} Shade{commit.count > 1 ? "s" : ""}
        </h2>
        <p className="mt-2 text-sm text-mist-muted">
          Tier cap locked at commit: up to <span style={{ color: tierInfo(commit.maxTier).color }}>{tierInfo(commit.maxTier).name}</span>.
        </p>
        <p className="mt-2 text-sm text-mist-muted">
          Your tiers come from the hash of block {commit.target.toString()}. Nobody can change them now, including
          whoever sends the reveal.
        </p>
      </div>
      <ol className="flex w-full max-w-md flex-col gap-2 text-left text-sm">
        {steps.map((s, i) => (
          <li key={i} className="flex items-center gap-3">
            <span
              aria-hidden
              className={`h-3 w-3 px-corners [--step:1px] ${s.done ? "bg-ghost shadow-[0_0_10px_#5eead4]" : "bg-night-700"}`}
            />
            <span className={s.done ? "text-mist" : "text-mist-faint"}>{s.label}</span>
            {s.done && <span className="sr-only">(done)</span>}
          </li>
        ))}
      </ol>
      <p className="tabular text-xs text-mist-faint" aria-live="polite">
        {arb !== null ? `Current block ${arb.toString()} · target ${commit.target.toString()}` : "Reading the chain…"}
        {phase === "waiting-keeper" && " · the keeper is revealing"}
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
        <div className="flex w-full max-w-md flex-col gap-3">
          <Notice>The keeper is late. Anyone can reveal; the outcome is already fixed.</Notice>
          <button
            type="button"
            className="btn-obol"
            disabled={tx.busy || !wallet.rightChain}
            onClick={() => tx.run({ address: urn, abi: summoningUrnAbi, functionName: "reveal", args: [commit.id] })}
          >
            {txLabel(tx.status) ?? "Reveal now"}
          </button>
          {tx.error && <Notice tone="error">{tx.error}</Notice>}
        </div>
      )}
    </Panel>
  );
}
