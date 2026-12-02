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
    return config;
  },
};
export default nextConfig;
