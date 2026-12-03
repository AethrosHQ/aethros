"use client";
import { ConnectButton } from "@rainbow-me/rainbowkit";

/** Neutral wallet control: "Connect wallet", a wrong-network warning, or the mono address. */
export function WalletButton({ size = "md" }: { size?: "md" | "lg" }) {
  return (
    <ConnectButton.Custom>
      {({ account, chain, mounted, openAccountModal, openChainModal, openConnectModal }) => {
        const ready = mounted;
        const connected = ready && account && chain;
        const cls = `btn-secondary ${size === "lg" ? "btn-lg" : "h-9 px-3.5"}`;
        return (
          <div aria-hidden={!ready} className={ready ? "" : "pointer-events-none select-none opacity-0"}>
            {!connected ? (
              <button type="button" className={cls} onClick={openConnectModal}>
                Connect wallet
              </button>
            ) : chain.unsupported ? (
              <button type="button" className={`${cls} !border-down/60 !text-[#FFA198]`} onClick={openChainModal}>
                Wrong network
              </button>
            ) : (
              <button type="button" className={`${cls} font-mono text-[13px]`} onClick={openAccountModal}>
                <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-up" />
                {account.displayName}
              </button>
            )}
          </div>
        );
      }}
    </ConnectButton.Custom>
  );
}
