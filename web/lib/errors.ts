import { BaseError, ContractFunctionRevertedError, RawContractError } from "viem";

/** True only when the call reached the contract and reverted (e.g. ERC721NonexistentToken). */
export function isContractRevert(err: unknown): boolean {
  if (!(err instanceof BaseError)) return false;
  return (
    err.walk((e) => e instanceof ContractFunctionRevertedError || e instanceof RawContractError) !== null
  );
}

const FRIENDLY: Record<string, string> = {
  TooSoon: "Too soon: the pool can be harvested once every 24 hours.",
  NothingToHarvest: "Nothing to harvest: the pool has no undistributed HYPE yet.",
  EnforcedPause: "This action is paused right now.",
  SaleIsClosed: "The sale is closed.",
  WaveCapExceeded: "Not enough Shades left in this wave for that many.",
  InvalidCount: "That count is not allowed.",
  WrongPayment: "The payment did not match the price. Refresh and try again.",
  TooEarly: "The target block has not passed yet. Try again in a moment.",
  AlreadyRevealed: "This summon is already revealed.",
  UnknownCommit: "Unknown summon.",
  NotTokenOwner: "You do not own this Shade.",
  EscrowExceeded: "The reveal could not be paid from escrow.",
  MaxTierBelowMinimum:
    "Another summon landed first and the best tier the Reserve can cover dropped. Check the new odds and try again.",
};

/** Name of the custom error a contract call reverted with, if viem could decode it. */
export function revertName(err: unknown): string | undefined {
  if (!(err instanceof BaseError)) return undefined;
  const r = err.walk((e) => e instanceof ContractFunctionRevertedError);
  return r instanceof ContractFunctionRevertedError ? r.data?.errorName : undefined;
}

/** A short, human message for a failed simulate/write. */
export function friendlyError(err: unknown): string {
  const name = revertName(err);
  if (name && FRIENDLY[name]) return FRIENDLY[name];
  if (name) return `The transaction would fail (${name}).`;
  const text = err instanceof BaseError ? err.shortMessage : err instanceof Error ? err.message : String(err);
  if (/user rejected|user denied|rejected the request/i.test(text)) return "Request rejected in your wallet.";
  if (/insufficient funds/i.test(text)) return "Not enough HYPE in your wallet for this transaction.";
  return text.split("\n")[0].slice(0, 160);
}
