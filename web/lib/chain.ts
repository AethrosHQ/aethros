import { defineChain } from "viem";

export const elysium = defineChain({
  id: 99901,
  name: "Elysium",
  nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.elysium.kinetiq.xyz"] } },
  blockExplorers: { default: { name: "Elysium Explorer", url: "https://elysium.kinetiq.xyz/explorer" } },
});

export const anvilElysium = defineChain({
  ...elysium,
  rpcUrls: { default: { http: ["http://127.0.0.1:8545"] } },
});

export type NetworkName = "elysium" | "anvil";

export const network: NetworkName = process.env.NEXT_PUBLIC_NETWORK === "anvil" ? "anvil" : "elysium";

export const activeChain = network === "anvil" ? anvilElysium : elysium;
