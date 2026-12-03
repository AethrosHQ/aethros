import "./globals.css";
import "./motion.css";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { Ticker } from "@/components/Ticker";
import { tryDeployment } from "@/lib/contracts";
import { Loader, MOTION_BOOT } from "@/components/motion/Loader";
import { MotionRoot } from "@/components/motion/MotionRoot";
import { GeistMono, GeistSans, InstrumentSerif, InterTight } from "./fonts";
import { Providers } from "./providers";

const TITLE = "Aethros · HYPE-backed Shades on Elysium";
const DESCRIPTION =
  "Commit-reveal gacha on Elysium. Each Shade is an ERC-6551 account that holds HYPE and can only be emptied by Ascend.";

const site = process.env.NEXT_PUBLIC_SITE_URL;

export const metadata: Metadata = {
  ...(site ? { metadataBase: new URL(site) } : {}),
  title: { default: TITLE, template: "%s · Aethros" },
  description: DESCRIPTION,
  openGraph: { title: TITLE, description: DESCRIPTION, siteName: "Aethros", type: "website" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export const viewport: Viewport = { themeColor: "#07090D" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${GeistSans.variable} ${GeistMono.variable} ${InstrumentSerif.variable} ${InterTight.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: MOTION_BOOT }} />
      </head>
      <body>
        <Loader />
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-raised focus:px-4 focus:py-2"
        >
          Skip to content
        </a>
        <Providers deployment={tryDeployment()}>
          <SiteHeader />
          <Ticker />
          <main id="main" className="mx-auto w-full max-w-page px-4 pt-10 sm:px-6 sm:pt-14">
            {children}
          </main>
          <SiteFooter />
        </Providers>
        <MotionRoot />
      </body>
    </html>
  );
}
