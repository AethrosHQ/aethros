import { defineChain } from "viem";

export const elysium = defineChain({
  id: 99901,
  name: "Elysium",
  nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.elysium.kinetiq.xyz"] } },
  blockExplorers: { default: { name: "Elysium Explorer", url: "https://elysium.kinetiq.xyz/explorer" } },
  // Verified deployed on Elysium; a local fork inherits it.
  contracts: { multicall3: { address: "0xcA11bde05977b3631167028862bE2a173976CA11" } },
});

export const anvilElysium = defineChain({
  ...elysium,
  rpcUrls: { default: { http: ["http://127.0.0.1:8545"] } },
});

export type NetworkName = "elysium" | "anvil";

export const network: NetworkName = process.env.NEXT_PUBLIC_NETWORK === "anvil" ? "anvil" : "elysium";

export const activeChain = network === "anvil" ? anvilElysium : elysium;
