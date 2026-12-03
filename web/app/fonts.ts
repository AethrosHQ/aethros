import localFont from "next/font/local";

export { GeistSans } from "geist/font/sans";
export { GeistMono } from "geist/font/mono";

/** The one editorial accent: a single italic word per headline. Bundled locally, no network at build. */
export const InstrumentSerif = localFont({
  src: [
    {
      path: "../node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2",
      weight: "400",
      style: "italic",
    },
  ],
  variable: "--font-serif",
  display: "swap",
  fallback: ["Georgia", "serif"],
});
