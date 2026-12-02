import { BaseError, ContractFunctionRevertedError, RawContractError } from "viem";

/** True only when the call reached the contract and reverted (e.g. ERC721NonexistentToken). */
export function isContractRevert(err: unknown): boolean {
  if (!(err instanceof BaseError)) return false;
  return (
    err.walk((e) => e instanceof ContractFunctionRevertedError || e instanceof RawContractError) !== null
  );
}
