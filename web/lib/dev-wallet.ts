// Local development only: a RainbowKit wallet backed by wagmi's mock connector. It holds an
// anvil unlocked-account ADDRESS (no key); anvil signs eth_sendTransaction for it. Imported only
// when NEXT_PUBLIC_NETWORK === "anvil", so it never ships in an Elysium build.
import type { Wallet } from "@rainbow-me/rainbowkit";
import { createConnector } from "wagmi";
import { mock } from "wagmi/connectors";

/**
 * Anvil default account #0 (unlocked on every anvil node; also the local deployer). On an Elysium
 * fork most other well-known anvil accounts carry EIP-7702 delegations to sweeper contracts (any
 * HYPE they receive is swept away) or start unfunded. To use another one, clear and fund it first:
 * `cast rpc anvil_setCode <address> 0x` and `cast rpc anvil_setBalance <address> <wei>`.
 */
export const DEV_ACCOUNT = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266" as const;

export const devWallet = (): Wallet => ({
  id: "anvil-dev",
  name: "Anvil dev account",
  iconUrl: "/brand/logo.svg",
  iconBackground: "#0a0f22",
  createConnector: (walletDetails) =>
    createConnector((config) => {
      const base = mock({ accounts: [DEV_ACCOUNT], features: { reconnect: true, defaultConnected: true } })(config);
      const storage = config.storage as
        | { getItem(k: string): Promise<unknown> | unknown; setItem(k: string, v: unknown): unknown; removeItem(k: string): unknown }
        | null
        | undefined;
      return {
        ...base,
        ...walletDetails,
        // Survive page reloads, but only when this was the wallet last connected and not disconnected.
        async isAuthorized() {
          const recent = await storage?.getItem("recentConnectorId");
          const off = await storage?.getItem("anvil-dev.disconnected");
          return recent === "anvil-dev" && !off && base.isAuthorized();
        },
        async connect(params) {
          await storage?.removeItem("anvil-dev.disconnected");
          return base.connect(params);
        },
        async disconnect() {
          await storage?.setItem("anvil-dev.disconnected", true);
          return base.disconnect();
        },
      };
    }),
});
