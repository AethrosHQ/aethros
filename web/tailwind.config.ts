import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        abyss: "#04060d",
        night: { 950: "#060914", 900: "#0a0f22", 800: "#10183a", 700: "#18224a", line: "#212c56" },
        ghost: { DEFAULT: "#5eead4", soft: "#99f6e4", deep: "#14b8a6", dim: "#0f4c48" },
        obol: { DEFAULT: "#d9a23a", light: "#f6d36b", deep: "#8a5a12" },
        aether: { DEFAULT: "#d9fbff", glow: "#7fefff" },
        mist: { DEFAULT: "#e7ecf7", muted: "#97a3c4", faint: "#5d6990" },
        rekt: "#f87171",
      },
      fontFamily: {
        display: ["Cinzel", "Georgia", "serif"],
        sans: ["'Manrope Variable'", "system-ui", "sans-serif"],
        mono: ["'JetBrains Mono'", "ui-monospace", "monospace"],
      },
      keyframes: {
        float: { "0%,100%": { transform: "translateY(0)" }, "50%": { transform: "translateY(-10px)" } },
        drift: { "0%": { transform: "translateY(0)", opacity: "0" }, "20%": { opacity: "0.9" }, "100%": { transform: "translateY(-120px)", opacity: "0" } },
        shimmer: { "0%": { backgroundPosition: "-200% 0" }, "100%": { backgroundPosition: "200% 0" } },
        spin: { to: { transform: "rotate(360deg)" } },
      },
      animation: {
        float: "float 6s ease-in-out infinite",
        shimmer: "shimmer 3s linear infinite",
        "spin-slow": "spin 14s linear infinite",
      },
    },
  },
  plugins: [],
};
export default config;
