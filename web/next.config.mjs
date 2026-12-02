/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: import.meta.dirname,
  outputFileTracingIncludes: {
    "/api/card/[id]": [
      "./public/layers/**/*",
      "./public/brand/*",
      "./node_modules/@fontsource/cinzel/files/*.woff",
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
export default nextConfig;
