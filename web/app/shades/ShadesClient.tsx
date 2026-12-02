"use client";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ShadeCard } from "@/components/ShadeCard";
import { Hype, Notice, Panel, Stat } from "@/components/ui";
import { harvestPoolAbi, shadeNftAbi } from "@/lib/abi";
import { useAddresses } from "@/lib/deployment-context";
import { formatHype } from "@/lib/format";
import { txLabel, useContractTx, useOwnedShades, useWalletState, type OwnedShade } from "@/lib/hooks";
import { settleTargets } from "@/lib/summon";
import { ascendPayout, tierInfo } from "@/lib/tiers";

export function ShadesClient() {
  const { pool } = useAddresses();
  const wallet = useWalletState();
  const { data: shades, isLoading, isError, refetch } = useOwnedShades(wallet.address);
  const [selected, setSelected] = useState<Set<bigint>>(new Set());
  const [ascending, setAscending] = useState<OwnedShade | null>(null);
  const settleTx = useContractTx();

  if (!wallet.connected) {
    return (
      <Panel className="flex flex-col items-center gap-4 p-10 text-center">
        <p className="text-mist-muted">Connect a wallet to see the Shades you hold.</p>
        <ConnectButton />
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
      <div className="grid grid-cols-2 gap-6 md:grid-cols-3 lg:grid-cols-4" aria-busy="true">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="aspect-[600/840] animate-pulse rounded-[14px] bg-night-900/60" />
        ))}
      </div>
    );
  }
  if (shades.length === 0) {
    return (
      <Panel className="flex flex-col items-center gap-4 p-10 text-center">
        <p className="font-display text-xl">No Shades yet</p>
        <p className="text-mist-muted">The Urn is waiting. Every Shade you summon appears here.</p>
        <Link href="/summon" className="btn-obol">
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

  return (
    <div className="flex flex-col gap-8">
      <Panel className="flex flex-col gap-6 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="grid grid-cols-2 gap-6 sm:grid-cols-3">
          <Stat label="Shades held">{shades.length}</Stat>
          <Stat label="Total value">
            <Hype wei={total} />
          </Stat>
          <Stat label="Pending rewards">
            <Hype wei={pendingTotal} />
          </Stat>
        </div>
        <div className="flex flex-col items-stretch gap-2 sm:items-end">
          <button
            type="button"
            className="btn-ghost"
            disabled={targets.length === 0 || settleTx.busy || !wallet.rightChain}
            onClick={async () => {
              const r = await settleTx.run({ address: pool, abi: harvestPoolAbi, functionName: "settle", args: [targets] });
              if (r) setSelected(new Set());
            }}
          >
            {txLabel(settleTx.status) ??
              (selected.size > 0 ? `Settle selected (${targets.length})` : `Settle all (${targets.length})`)}
          </button>
          {targets.length === 0 && <span className="text-xs text-mist-faint">Nothing pending to settle.</span>}
          {settleTx.status === "success" && <span className="text-xs text-ghost">Rewards moved into the Shade wallets.</span>}
          {settleTx.error && <Notice tone="error">{settleTx.error}</Notice>}
        </div>
      </Panel>

      <ul className="grid grid-cols-1 gap-x-6 gap-y-10 min-[420px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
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
      className="m-auto w-[min(92vw,460px)] bg-transparent p-0 text-mist backdrop:bg-abyss/80 backdrop:backdrop-blur-sm"
    >
      <div className="panel flex flex-col gap-5 p-6 sm:p-8">
        <span className="panel-edge" aria-hidden />
        <p className="label-pixel text-aether">Ascend</p>
        <h2 id="ascend-title" className="text-2xl font-bold">
          {done ? `Shade #${shade.id} has ascended` : `Release Shade #${shade.id}?`}
        </h2>
        {done ? (
          <p className="text-mist-muted">Its HYPE is in your wallet. The soul rises into the Aether.</p>
        ) : (
          <>
            <p className="text-lg text-mist">
              You receive 95% of <strong className="text-aether">{formatHype(shade.value, 6, true)} HYPE</strong>
              <span className="text-mist-muted"> = about {formatHype(ascendPayout(shade.value), 6, true)} HYPE.</span>
            </p>
            <ul className="space-y-1 text-sm text-mist-muted">
              <li>
                Value = wallet <Hype wei={shade.balance} decimals={6} /> + pending <Hype wei={shade.pending} decimals={6} />.
              </li>
              <li>5% goes to the Harvest pool for the remaining holders.</li>
              <li>
                This <span style={{ color: t.color }}>{t.name}</span> Shade is burned. This cannot be undone.
              </li>
            </ul>
          </>
        )}
        {tx.error && <Notice tone="error">{tx.error}</Notice>}
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" className="btn-ghost" onClick={() => ref.current?.close()} disabled={tx.busy}>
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
    </dialog>
  );
}
