import "@fontsource/cinzel/600.css";
import "@fontsource/cinzel/700.css";
import "@fontsource/cinzel/900.css";
import "@fontsource-variable/manrope";
import "@fontsource/jetbrains-mono/500.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { tryDeployment } from "@/lib/contracts";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: { default: "AETHROS · Shades of Elysium", template: "%s · AETHROS" },
  description: "Summon Shades of fallen traders on Elysium. Every Shade carries real HYPE in a locked wallet.",
  icons: { icon: "/brand/logo.svg" },
};

export const viewport: Viewport = { themeColor: "#04060d" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:bg-night-800 focus:px-4 focus:py-2">
          Skip to content
        </a>
        <Providers deployment={tryDeployment()}>
          <SiteHeader />
          <main id="main" className="mx-auto w-full max-w-6xl px-4 pt-8 sm:px-6 sm:pt-12">
            {children}
          </main>
          <SiteFooter />
        </Providers>
      </body>
    </html>
  );
}
