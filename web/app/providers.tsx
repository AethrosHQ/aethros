"use client";
import "@rainbow-me/rainbowkit/styles.css";
import { darkTheme, RainbowKitProvider } from "@rainbow-me/rainbowkit";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { WagmiProvider } from "wagmi";
import type { Deployment } from "@/lib/contracts";
import { DeploymentProvider } from "@/lib/deployment-context";
import { wagmiConfig } from "@/lib/wagmi";

const theme = darkTheme({
  accentColor: "#E6EDF3",
  accentColorForeground: "#07090D",
  borderRadius: "small",
  fontStack: "system",
  overlayBlur: "small",
});
theme.colors.modalBackground = "#0D1117";
theme.colors.modalBorder = "#1E2632";
theme.colors.generalBorder = "#1E2632";
theme.colors.actionButtonSecondaryBackground = "#131922";
theme.colors.connectButtonBackground = "#131922";
theme.colors.modalBackdrop = "rgba(7, 9, 13, 0.72)";
theme.colors.modalText = "#E6EDF3";
theme.colors.modalTextSecondary = "#8B96A5";
theme.shadows.dialog = "none";
theme.fonts.body = "var(--font-geist-sans), system-ui, sans-serif";

export function Providers({ deployment, children }: { deployment: Deployment | null; children: ReactNode }) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 5_000, refetchOnWindowFocus: false } } }),
  );
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider theme={theme} modalSize="compact" appInfo={{ appName: "Aethros" }}>
          <DeploymentProvider value={deployment}>{children}</DeploymentProvider>
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
