import { parseAbi } from "viem";

export const ARBSYS_ADDRESS = "0x0000000000000000000000000000000000000064" as const;

export const arbSysAbi = parseAbi(["function arbBlockNumber() view returns (uint256)"]);

/** Hand-written subset of SummoningUrn; keep in sync with contracts/src/SummoningUrn.sol. */
export const urnAbi = parseAbi([
  "function commit(uint8 count, uint8 minMaxTier) payable returns (uint256 id)",
  "function reveal(uint256 id)",
  "function price() view returns (uint256)",
  "function currentMaxTier(uint8 count) view returns (uint8)",
  "function commitCount() view returns (uint256)",
  "function commits(uint256 id) view returns (address user, uint8 count, uint8 maxTier, uint256 target, uint256 locked, bool revealed)",
  "event Committed(uint256 indexed id, address indexed user, uint8 count, uint8 maxTier, uint256 target)",
  "event Revealed(uint256 indexed id, uint256[] tokenIds, uint8[] tiers)",
  "error AlreadyRevealed()",
  "error TooEarly()",
  "error UnknownCommit()",
  "error EscrowExceeded()",
  "error MaxTierBelowMinimum(uint8 maxTier, uint8 minMaxTier)",
  "error EnforcedPause()",
]);

export const poolAbi = parseAbi([
  "function harvest()",
  "function lastHarvest() view returns (uint256)",
  "function totalWeight() view returns (uint256)",
  "error TooSoon()",
  "error NothingToHarvest()",
  "error EnforcedPause()",
]);

/** Montra token and its LaunchHook (claim is callable only by the pool's fee recipient). */
export const montraTokenAbi = parseAbi([
  "function hook() view returns (address)",
  "function poolId() view returns (bytes32)",
]);

export const launchHookAbi = parseAbi([
  "function claim(bytes32 poolId, address to) returns (uint256 amount)",
  "function pendingCreator(bytes32 poolId) view returns (uint256)",
  "event CreatorFeesClaimed(bytes32 indexed poolId, address indexed recipient, uint256 amount)",
]);
