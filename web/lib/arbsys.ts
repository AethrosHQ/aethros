// ArbSys precompile (Arbitrum Orbit). On a local anvil fork the DevArbSys stand-in answers here.
export const ARBSYS_ADDRESS = "0x0000000000000000000000000000000000000064" as const;

export const arbSysAbi = [
  { type: "function", name: "arbBlockNumber", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
] as const;
