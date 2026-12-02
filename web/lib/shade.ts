import { createPublicClient, formatEther, http } from "viem";
import { isContractRevert } from "./errors";
import { activeChain } from "./chain";
import { contracts } from "./contracts";
import manifest from "./manifest.json";
import { traitsFromSeed, type Traits } from "./traits";

export const publicClient = createPublicClient({ chain: activeChain, transport: http() });

export const TIER_NAMES = ["Common", "Rare", "Epic", "Legendary", "Mythic"] as const;

export type ShadeData = {
  id: bigint;
  tier: number;
  tierName: string;
  traits: Traits;
  account: `0x${string}`;
  balance: bigint;
  pending: bigint;
  value: bigint;
  harvests: number;
};

/** Parses a route param into a token id, or null if it is not a plain decimal integer. */
export function parseId(raw: string): bigint | null {
  if (!/^\d{1,18}$/.test(raw)) return null;
  return BigInt(raw);
}

/** HYPE amount with at most 4 decimals, trailing zeros trimmed. Rounds down. */
export function formatHype(wei: bigint): string {
  const [int, frac = ""] = formatEther(wei).split(".");
  const f = frac.slice(0, 4).replace(/0+$/, "");
  return f ? `${int}.${f}` : int;
}

/** Reads a Shade from chain. Returns null when the token is unminted or burned. */
export async function readShade(id: bigint): Promise<ShadeData | null> {
  try {
    await publicClient.readContract({ ...contracts.nft, functionName: "ownerOf", args: [id] });
  } catch (err) {
    if (isContractRevert(err)) return null; // unminted or burned
    throw err; // RPC/transport failure: let the route answer 502
  }
  // multicall3 availability on Elysium is not guaranteed, so plain parallel reads.
  const [tier, seed, account, pending, harvests] = await Promise.all([
    publicClient.readContract({ ...contracts.nft, functionName: "tierOf", args: [id] }),
    publicClient.readContract({ ...contracts.nft, functionName: "seedOf", args: [id] }),
    publicClient.readContract({ ...contracts.nft, functionName: "accountOf", args: [id] }),
    publicClient.readContract({ ...contracts.pool, functionName: "pending", args: [id] }),
    publicClient.readContract({ ...contracts.pool, functionName: "harvestsSince", args: [id] }),
  ]);
  const balance = await publicClient.getBalance({ address: account });
  const t = Number(tier);
  return {
    id,
    tier: t,
    tierName: TIER_NAMES[t] ?? `Tier ${t}`,
    traits: traitsFromSeed(seed, t),
    account,
    balance,
    pending,
    value: balance + pending,
    harvests: Number(harvests),
  };
}

export const layerOrder = manifest.order as string[];
export const layerNames = manifest.names as Record<string, string[]>;
