import { describe, expect, it } from "vitest";
import { BaseError, ContractFunctionExecutionError, ContractFunctionRevertedError, HttpRequestError } from "viem";
import { shadeNftAbi } from "../lib/abi";
import { isContractRevert } from "../lib/errors";

const base = { abi: shadeNftAbi, functionName: "ownerOf", args: [1n] } as const;

describe("isContractRevert", () => {
  it("treats a contract revert as not-found", () => {
    const revert = new ContractFunctionRevertedError({ abi: shadeNftAbi, functionName: "ownerOf", message: "reverted" });
    expect(isContractRevert(new ContractFunctionExecutionError(revert, base))).toBe(true);
  });

  it("does not treat a transport error as a revert", () => {
    const http = new HttpRequestError({ url: "http://127.0.0.1:8545", status: 503 });
    expect(isContractRevert(new ContractFunctionExecutionError(http, base))).toBe(false);
    expect(isContractRevert(http)).toBe(false);
  });

  it("does not treat unknown errors as a revert", () => {
    expect(isContractRevert(new Error("fetch failed"))).toBe(false);
    expect(isContractRevert(new BaseError("timeout"))).toBe(false);
  });
});
