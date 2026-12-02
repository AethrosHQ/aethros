import { network } from "./chain";
import { shadeNftAbi, harvestPoolAbi, summoningUrnAbi } from "./abi";

export type Deployment = {
  registry: `0x${string}`;
  accountImpl: `0x${string}`;
  nft: `0x${string}`;
  pool: `0x${string}`;
  urn: `0x${string}`;
  chainId: number;
  /** L2 block of the deploy, recorded by scripts/sync.mjs from the Deploy broadcast when known. */
  deployBlock?: number;
};

function load(): Deployment {
  try {
    // Resolved at build time; only deployments synced into lib/deployments exist.
    return require(`./deployments/${network}.json`) as Deployment;
  } catch {
    throw new Error(
      `Missing web/lib/deployments/${network}.json. Deploy the contracts, then run "npm run sync" in web/.`,
    );
  }
}

/** Deployment for the active network, or null when it has not been deployed yet. */
export function tryDeployment(): Deployment | null {
  try {
    return deployment();
  } catch {
    return null;
  }
}

let cached: Deployment | undefined;
/** Deployment for the active network; throws a clear error when its file is missing. */
export const deployment = (): Deployment => (cached ??= load());

// Addresses resolve lazily so a missing deployments file fails the request, not the build.
export const contracts = {
  get nft() {
    return { address: deployment().nft, abi: shadeNftAbi } as const;
  },
  get pool() {
    return { address: deployment().pool, abi: harvestPoolAbi } as const;
  },
  get urn() {
    return { address: deployment().urn, abi: summoningUrnAbi } as const;
  },
};

export { shadeNftAbi, harvestPoolAbi, summoningUrnAbi };
