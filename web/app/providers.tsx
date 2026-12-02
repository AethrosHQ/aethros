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
  accentColor: "#d9a23a",
  accentColorForeground: "#04060d",
  borderRadius: "small",
  fontStack: "system",
  overlayBlur: "small",
});
theme.colors.modalBackground = "#0a0f22";
theme.colors.connectButtonBackground = "#10183a";
theme.fonts.body = "'Manrope Variable', system-ui, sans-serif";

export function Providers({ deployment, children }: { deployment: Deployment | null; children: ReactNode }) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 5_000, refetchOnWindowFocus: false } } }),
  );
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider theme={theme} modalSize="compact" appInfo={{ appName: "AETHROS" }}>
          <DeploymentProvider value={deployment}>{children}</DeploymentProvider>
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
