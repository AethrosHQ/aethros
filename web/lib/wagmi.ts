import { connectorsForWallets, type WalletList } from "@rainbow-me/rainbowkit";
import {
  coinbaseWallet,
  injectedWallet,
  metaMaskWallet,
  rabbyWallet,
  rainbowWallet,
  walletConnectWallet,
} from "@rainbow-me/rainbowkit/wallets";
import { createConfig, http } from "wagmi";
import { activeChain } from "./chain";

const projectId = process.env.NEXT_PUBLIC_WC_PROJECT_ID ?? "";

// WalletConnect-backed wallets need a project id; without one only injected wallets are offered.
const wallets: WalletList = [
  {
    groupName: "Wallets",
    wallets: projectId
      ? [injectedWallet, metaMaskWallet, rabbyWallet, rainbowWallet, coinbaseWallet, walletConnectWallet]
      : [injectedWallet, rabbyWallet, coinbaseWallet],
  },
];

// Statically false outside anvil builds, so the bundler drops the dev wallet entirely.
if (process.env.NEXT_PUBLIC_NETWORK === "anvil") {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { devWallet } = require("./dev-wallet") as typeof import("./dev-wallet");
  wallets.unshift({ groupName: "Local development", wallets: [devWallet] });
}

const connectors = connectorsForWallets(wallets, {
  appName: "AETHROS",
  appDescription: "Shades of fallen traders, summoned on Elysium.",
  projectId: projectId || "unused",
});

export const wagmiConfig = createConfig({
  chains: [activeChain],
  connectors,
  transports: { [activeChain.id]: http() },
  ssr: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
