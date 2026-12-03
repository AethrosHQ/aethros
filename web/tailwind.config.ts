import type { Config } from "tailwindcss";

// One calm, technical palette: near-black canvas, hairline borders, one cyan accent.
// Tier colours live in lib/tiers.ts and only ever appear as small data dots next to the art.
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#07090D",
        surface: "#0D1117",
        raised: "#131922",
        line: { DEFAULT: "#1E2632", strong: "#263040" },
        fg: { DEFAULT: "#E6EDF3", muted: "#8B96A5", faint: "#5B6573" },
        accent: { DEFAULT: "#7FE7F2", dim: "#2A4A50" },
        up: "#3FB950",
        down: "#F85149",
      },
      fontFamily: {
        sans: ["var(--font-geist-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["var(--font-geist-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
        serif: ["var(--font-serif)", "Georgia", "serif"],
        display: ["var(--font-display)", "var(--font-geist-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      maxWidth: {
        page: "1200px",
      },
      letterSpacing: {
        tightest: "-0.035em",
        display: "-0.04em",
      },
      keyframes: {
        "tile-in": {
          "0%": { opacity: "0", transform: "scale(0.96)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
        "fade-in": { "0%": { opacity: "0" }, "100%": { opacity: "1" } },
        "ring-spin": { to: { transform: "rotate(360deg)" } },
        blink: { "0%,100%": { opacity: "1" }, "50%": { opacity: "0.35" } },
      },
      transitionTimingFunction: {
        expo: "cubic-bezier(.16,1,.3,1)",
        quart: "cubic-bezier(.25,1,.5,1)",
      },
      animation: {
        "tile-in": "tile-in 420ms cubic-bezier(.2,.7,.2,1) both",
        "fade-in": "fade-in 400ms ease-out both",
        "ring-spin": "ring-spin 240s linear infinite",
        blink: "blink 2.4s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
export default config;
