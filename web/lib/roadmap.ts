// Roadmap and changelog content. Shipped entries carry a month; future items never carry a date,
// because they are plans, not promises.
import type { Deployment } from "./contracts";
import { MONTRA_TRADE_URL, TOKEN_ADDRESS } from "./links";

export type Status = "shipped" | "progress" | "planned";

export const STATUS_LABEL: Record<Status, string> = {
  shipped: "Shipped",
  progress: "In progress",
  planned: "Planned",
};

export type RoadmapItem = {
  text: string;
  status: Status;
  /** Short mono detail shown beside the text. */
  meta?: string;
  /** Renders the live Genesis wave progress under the item. */
  genesisProgress?: boolean;
};

export type Phase = {
  id: "now" | "next" | "later";
  index: string;
  when: string;
  name: string;
  status: Status;
  summary: string;
  items: RoadmapItem[];
};

export const PHASES: Phase[] = [
  {
    id: "now",
    index: "01",
    when: "Now",
    name: "Genesis",
    status: "progress",
    summary: "The first wave is open. Shades are summoned, harvested daily and earning points.",
    items: [
      { text: "Genesis wave: 333 Shades.", status: "progress", meta: "0.25 HYPE each", genesisProgress: true },
      { text: "Daily Harvest and Obol Points Season 1 running.", status: "shipped", meta: "keeper · daily" },
      { text: "Mobile wallets via WalletConnect.", status: "planned" },
    ],
  },
  {
    id: "next",
    index: "02",
    when: "Next",
    name: "Token",
    status: "progress",
    summary: "The AETHROS token, its fees routed back to the Harvest Pool, and the Season 1 airdrop.",
    items: [
      { text: "AETHROS token launch on Montra.", status: "shipped", meta: `${TOKEN_ADDRESS.slice(0, 6)}…${TOKEN_ADDRESS.slice(-4)} · paired with HYPE` },
      { text: "50% of creator trading fees flow to the Harvest Pool.", status: "planned", meta: "fees → Harvest Pool" },
      {
        text: "Obol Points Season 1 snapshot. Token airdrop by points; the allocation is announced before the snapshot.",
        status: "planned",
        meta: "airdrop by points",
      },
      {
        text: "Awaken: use the token to raise a Shade's Harvest weight up to 3×. The booster hook is already in the HarvestPool contract (capped, 48h activation delay).",
        status: "planned",
        meta: "up to 3× · 48h delay",
      },
    ],
  },
  {
    id: "later",
    index: "03",
    when: "Later",
    name: "Expansion",
    status: "planned",
    summary: "A wider collection, a voice for holders, and Shades that work across Elysium.",
    items: [
      { text: "Independent contract review by a security auditor.", status: "shipped", meta: "informal review · no public report yet" },
      { text: "Published written review report.", status: "planned" },
      { text: "Next wave (at least +333 Shades).", status: "planned" },
      { text: "Holder voting weighted by tier.", status: "planned" },
      { text: "Holder-only channel.", status: "planned" },
      { text: "Obol Points Season 2.", status: "planned" },
      { text: "Shades as collateral on Elysium lending, via partnerships.", status: "planned" },
    ],
  },
];

export type Release = {
  id: string;
  date: string;
  title: string;
  items: string[];
  /** Contracts listed beside this release; the deployment contracts when omitted. */
  contracts?: ContractRef[];
  /** Extra link shown under the contracts. */
  action?: { label: string; href: string };
};

export const RELEASES: Release[] = [
  {
    id: "token",
    date: "December 2026",
    title: "AETHROS token live on Montra, paired with HYPE",
    items: [
      "The AETHROS token is an ERC-20 launched on Montra and paired with native HYPE on Elysium.",
      "50% of its creator trading fees flow to the Harvest Pool and are shared daily with every Shade by tier.",
    ],
    contracts: [{ name: "AETHROS token", address: TOKEN_ADDRESS }],
    action: { label: "Trade on Montra", href: MONTRA_TRADE_URL },
  },
  {
    id: "genesis",
    date: "December 2026",
    title: "Genesis launch",
    items: [
      "AETHROS contracts live on Elysium mainnet (chain 99901). Source verified on the Elysium explorer.",
      "Summon: commit-reveal at 0.25 HYPE, Genesis wave of 333 Shades.",
      "Every Shade holds real HYPE in a locked ERC-6551 wallet. Daily Harvest. Ascend pays out 95%.",
      "Keeper reveals summons and runs the daily Harvest automatically.",
      "Obol Points Season 1 started with the first summon.",
      "Collection on OpenSea, site on aethros.xyz, code open source under MIT.",
    ],
  },
];

export type ContractRef = { name: string; address: `0x${string}` };

/** The three contracts linked from the changelog, in reading order. */
export function releaseContracts(d: Deployment | null): ContractRef[] {
  if (!d) return [];
  return [
    { name: "ShadeNFT", address: d.nft },
    { name: "SummoningUrn", address: d.urn },
    { name: "HarvestPool", address: d.pool },
  ];
}

/** Explorer page for an address, without a trailing slash on the base. */
export function explorerAddressUrl(base: string, address: string): string {
  return `${base.replace(/\/+$/, "")}/address/${address}`;
}

/** Wave progress as a 0–1 fraction, clamped. */
export function waveProgress(minted: number, cap: number): number {
  if (!(cap > 0) || !Number.isFinite(minted)) return 0;
  return Math.min(1, Math.max(0, minted / cap));
}
