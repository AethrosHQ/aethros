import { parseAbi } from "viem";

export const ARBSYS_ADDRESS = "0x0000000000000000000000000000000000000064" as const;

export const arbSysAbi = parseAbi(["function arbBlockNumber() view returns (uint256)"]);

export const urnAbi = parseAbi([
  "function reveal(uint256 id)",
  "function commits(uint256 id) view returns (address user, uint8 count, uint8 maxTier, uint256 target, uint256 locked, bool revealed)",
  "event Committed(uint256 indexed id, address indexed user, uint8 count, uint8 maxTier, uint256 target)",
  "event Revealed(uint256 indexed id, uint256[] tokenIds, uint8[] tiers)",
]);

export const poolAbi = parseAbi([
  "function harvest()",
  "function lastHarvest() view returns (uint256)",
  "function totalWeight() view returns (uint256)",
  "error TooSoon()",
  "error NothingToHarvest()",
]);
