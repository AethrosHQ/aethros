import { PHASE_PRODUCTION_BUILD } from "next/constants.js";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: import.meta.dirname,
  outputFileTracingIncludes: {
    "/api/card/[id]": [
      "./public/layers/**/*",
      "./node_modules/@fontsource/cinzel/files/cinzel-latin-*-normal.woff",
      "./node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-*-normal.woff",
    ],
    "/api/pfp/[id]": ["./public/layers/**/*"],
    "/api/sample/[i]": ["./public/layers/**/*"],
    "/opengraph-image": [
      "./public/layers/**/*",
      "./node_modules/geist/dist/fonts/geist-sans/Geist-SemiBold.ttf",
      "./node_modules/geist/dist/fonts/geist-mono/GeistMono-Regular.ttf",
      "./node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff",
    ],
  },
  webpack: (config) => {
    config.resolve.fallback = { ...config.resolve.fallback, "pino-pretty": false, lokijs: false, encoding: false };
    // Optional peers of @coinbase/cdp-sdk (pulled in via wagmi's baseAccount connector); unused here.
    config.resolve.alias = {
      ...config.resolve.alias,
      "@x402/core/client": false,
      "@x402/evm": false,
      "@x402/evm/exact/client": false,
      "@x402/evm/upto/client": false,
      "@x402/svm/exact/client": false,
      // React Native storage referenced by the MetaMask SDK browser build.
      "@react-native-async-storage/async-storage": false,
    };
    return config;
  },
};

/**
 * A hosted or CI production build must never point at a local anvil fork: the app would talk to
 * http://127.0.0.1:8545 and the dev wallet. Fail the build instead.
 */
export function assertNotAnvilInHostedBuild(env = process.env) {
  const set = (v) => !!v && v !== "0" && v.toLowerCase() !== "false";
  if (env.NEXT_PUBLIC_NETWORK === "anvil" && (set(env.VERCEL) || set(env.CI))) {
    throw new Error(
      'Refusing to build with NEXT_PUBLIC_NETWORK=anvil on a hosted/CI build (VERCEL or CI is set). Use "elysium".',
    );
  }
}

export default function config(phase) {
  if (phase === PHASE_PRODUCTION_BUILD) assertNotAnvilInHostedBuild();
  return nextConfig;
}
