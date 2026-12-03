"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { DownloadPfp, ShadeCard, shadeNumber, ShadeThumb } from "@/components/ShadeCard";
import { Hype, Notice, Panel, Skeleton, Stat, TierTag } from "@/components/ui";
import { WalletButton } from "@/components/WalletButton";
import { harvestPoolAbi, shadeNftAbi } from "@/lib/abi";
import { useAddresses } from "@/lib/deployment-context";
import { formatHype } from "@/lib/format";
import { txLabel, useContractTx, useOwnedShades, useWalletState, type OwnedShade } from "@/lib/hooks";
import { settleTargets } from "@/lib/summon";
import { ascendPayout, tierInfo } from "@/lib/tiers";

type View = "grid" | "table";
const VIEW_KEY = "aethros.shades.view";

function readView(): View {
  try {
    return window.localStorage.getItem(VIEW_KEY) === "table" ? "table" : "grid";
  } catch {
    return "grid";
  }
}

function storeView(v: View) {
  try {
    window.localStorage.setItem(VIEW_KEY, v);
  } catch {
    // storage blocked: the toggle still works for this visit
  }
}

export function ShadesClient() {
  const { pool } = useAddresses();
  const wallet = useWalletState();
  const { data: shades, isLoading, isError, refetch } = useOwnedShades(wallet.address);
  const [selected, setSelected] = useState<Set<bigint>>(new Set());
  const [ascending, setAscending] = useState<OwnedShade | null>(null);
  const [view, setView] = useState<View>("grid");
  const settleTx = useContractTx();

  useEffect(() => setView(readView()), []);

  if (!wallet.connected) {
    return (
      <Panel className="flex flex-col items-center gap-5 px-6 py-16 text-center">
        <p className="label">Wallet</p>
        <p className="text-fg-muted">Connect a wallet to see the Shades you hold.</p>
        <WalletButton size="lg" />
      </Panel>
    );
  }
  if (isError) {
    return (
      <Notice tone="error">
        Could not read your Shades from Elysium.{" "}
        <button type="button" className="underline" onClick={() => refetch()}>
          Try again
        </button>
      </Notice>
    );
  }
  if (isLoading || !shades) {
    return (
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4" aria-busy="true">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="aspect-[3/4]" />
        ))}
      </div>
    );
  }
  if (shades.length === 0) {
    return (
      <Panel className="flex flex-col items-center gap-4 px-6 py-16 text-center">
        <p className="label">Portfolio</p>
        <p className="text-[20px] font-medium tracking-tight">No Shades yet</p>
        <p className="text-fg-muted">Every Shade you summon appears here with its wallet value.</p>
        <Link href="/summon" className="btn-primary">
          Summon
        </Link>
      </Panel>
    );
  }

  const total = shades.reduce((a, s) => a + s.value, 0n);
  const pendingTotal = shades.reduce((a, s) => a + s.pending, 0n);
  const targets = settleTargets(shades, selected);
  const toggle = (id: bigint) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const settleLabel =
    txLabel(settleTx.status) ?? (selected.size > 0 ? `Settle selected (${targets.length})` : `Settle all (${targets.length})`);

  return (
    <div className="flex flex-col gap-6">
      <Panel className="flex flex-col gap-6 p-5 sm:p-6 md:flex-row md:items-center md:justify-between">
        <dl className="grid grid-cols-2 gap-6 sm:grid-cols-3 sm:gap-10">
          <Stat label="Shades held">{shades.length}</Stat>
          <Stat label="Total value">
            <Hype wei={total} />
          </Stat>
          <Stat label="Pending rewards">
            <Hype wei={pendingTotal} />
          </Stat>
        </dl>
        <div className="flex flex-col items-stretch gap-2 md:items-end">
          <button
            type="button"
            className="btn-secondary"
            disabled={targets.length === 0 || settleTx.busy || !wallet.rightChain}
            onClick={async () => {
              const r = await settleTx.run({ address: pool, abi: harvestPoolAbi, functionName: "settle", args: [targets] });
              if (r) setSelected(new Set());
            }}
          >
            {settleLabel}
          </button>
          {targets.length === 0 && <span className="text-xs text-fg-faint">Nothing pending to settle.</span>}
          {settleTx.status === "success" && <span className="text-xs text-up">Rewards moved into the Shade wallets.</span>}
          {settleTx.error && <Notice tone="error">{settleTx.error}</Notice>}
        </div>
      </Panel>

      <div className="flex items-center justify-between gap-4">
        <p className="font-mono text-xs text-fg-faint">
          {shades.length} Shade{shades.length === 1 ? "" : "s"}
          {selected.size > 0 && <span className="text-accent"> · {selected.size} selected</span>}
        </p>
        <div className="flex rounded-md border border-line p-0.5" role="group" aria-label="View">
          {(["grid", "table"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => {
                setView(v);
                storeView(v);
              }}
              className={`h-7 rounded px-3 font-mono text-[11.5px] capitalize transition-colors ${
                view === v ? "bg-raised text-fg" : "text-fg-faint hover:text-fg-muted"
              }`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      {view === "grid" ? (
        <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
          {shades.map((s) => (
            <li key={s.id.toString()}>
              <ShadeCard
                shade={s}
                selected={selected.has(s.id)}
                onToggle={() => toggle(s.id)}
                onAscend={() => setAscending(s)}
                disabled={!wallet.rightChain}
              />
            </li>
          ))}
        </ul>
      ) : (
        <Panel className="overflow-x-auto px-4 py-1 sm:px-5">
          <table className="table-data min-w-[760px]">
            <caption className="sr-only">Your Shades</caption>
            <thead>
              <tr>
                <th scope="col" className="w-8">
                  <span className="sr-only">Select</span>
                </th>
                <th scope="col">Shade</th>
                <th scope="col">Tier</th>
                <th scope="col" className="!text-right">Value</th>
                <th scope="col" className="!text-right">Wallet</th>
                <th scope="col" className="!text-right">Pending</th>
                <th scope="col" className="!text-right">Harvested</th>
                <th scope="col" className="!text-right">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shades.map((s) => (
                <tr key={s.id.toString()} className={selected.has(s.id) ? "bg-accent/[0.04]" : ""}>
                  <td>
                    <input
                      type="checkbox"
                      checked={selected.has(s.id)}
                      onChange={() => toggle(s.id)}
                      disabled={!wallet.rightChain}
                      aria-label={`Select Shade ${shadeNumber(s.id)}`}
                      className="h-3.5 w-3.5 accent-[#7FE7F2]"
                    />
                  </td>
                  <th scope="row">
                    <span className="flex items-center gap-3">
                      <ShadeThumb id={s.id} tier={s.tier} className="w-9 rounded border border-line" />
                      <span className="font-mono text-[13px]">{shadeNumber(s.id)}</span>
                    </span>
                  </th>
                  <td>
                    <TierTag tier={s.tier} />
                  </td>
                  <td className="num text-fg">
                    <Hype wei={s.value} unit={false} />
                  </td>
                  <td className="num text-fg-muted">{formatHype(s.balance, 4, true)}</td>
                  <td className={`num ${s.pending > 0n ? "text-up" : "text-fg-muted"}`}>
                    {s.pending > 0n ? "+" : ""}
                    {formatHype(s.pending, 4, true)}
                  </td>
                  <td className="num text-fg-muted">{s.harvests}×</td>
                  <td className="text-right">
                    <span className="inline-flex items-center gap-4">
                      <DownloadPfp id={s.id} />
                      <button type="button" className="link-action" onClick={() => setAscending(s)} disabled={!wallet.rightChain}>
                        Ascend
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}

      {ascending && <AscendDialog shade={ascending} onClose={() => setAscending(null)} />}
    </div>
  );
}

function AscendDialog({ shade, onClose }: { shade: OwnedShade; onClose: () => void }) {
  const { nft } = useAddresses();
  const tx = useContractTx();
  const ref = useRef<HTMLDialogElement>(null);
  const t = tierInfo(shade.tier);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const done = tx.status === "success";
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="ascend-title"
      className="m-auto w-[min(92vw,480px)] bg-transparent p-0 text-fg backdrop:bg-canvas/80 backdrop:backdrop-blur-sm"
    >
      <div className="overflow-hidden rounded-xl border border-line-strong bg-surface">
        <div className="flex items-center justify-between border-b border-line px-6 py-3.5">
          <span className="label">Ascend</span>
          <span className="font-mono text-xs text-fg-muted">{shadeNumber(shade.id)}</span>
        </div>
        <div className="flex flex-col gap-5 p-6">
          <div className="flex items-start gap-4">
            <ShadeThumb id={shade.id} tier={shade.tier} className="w-16 shrink-0 rounded-md border border-line" />
            <div className="min-w-0">
              <h2 id="ascend-title" className="text-[20px] tracking-tight">
                {done ? `Shade ${shadeNumber(shade.id)} has ascended` : `Burn Shade ${shadeNumber(shade.id)}?`}
              </h2>
              <TierTag tier={shade.tier} className="mt-1.5" />
            </div>
          </div>
          {done ? (
            <p className="text-fg-muted">Its HYPE is in your wallet. The soul rises into the Aether.</p>
          ) : (
            <>
              <dl className="flex flex-col divide-y divide-line rounded-md border border-line bg-canvas px-4 font-mono text-[13px]">
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="text-fg-faint">wallet</dt>
                  <dd><Hype wei={shade.balance} decimals={6} /></dd>
                </div>
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="text-fg-faint">pending</dt>
                  <dd><Hype wei={shade.pending} decimals={6} /></dd>
                </div>
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="text-fg-faint">fee to pool · 5%</dt>
                  <dd className="text-fg-muted">− {formatHype(shade.value - ascendPayout(shade.value), 6, true)}</dd>
                </div>
                <div className="flex justify-between gap-4 py-3">
                  <dt className="text-fg">you receive · 95%</dt>
                  <dd className="text-[15px] text-fg"><Hype wei={ascendPayout(shade.value)} decimals={6} /></dd>
                </div>
              </dl>
              <p className="text-[13px] leading-relaxed text-fg-muted">
                You receive 95% of {formatHype(shade.value, 6, true)} HYPE. The 5% fee goes to the Harvest pool for the
                remaining holders. This <span className="text-fg">{t.name}</span> Shade is burned. This cannot be undone.
              </p>
            </>
          )}
          {tx.error && <Notice tone="error">{tx.error}</Notice>}
          <div className="flex flex-wrap justify-end gap-3 border-t border-line pt-5">
            <button type="button" className="btn-secondary" onClick={() => ref.current?.close()} disabled={tx.busy}>
              {done ? "Close" : "Cancel"}
            </button>
            {!done && (
              <button
                type="button"
                className="btn-danger"
                disabled={tx.busy}
                onClick={() => tx.run({ address: nft, abi: shadeNftAbi, functionName: "ascend", args: [shade.id] })}
              >
                {txLabel(tx.status) ?? "Burn and ascend"}
              </button>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
