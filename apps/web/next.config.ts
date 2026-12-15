import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["allot-sdk", "semester-engine"],
  outputFileTracingRoot: new URL("../..", import.meta.url).pathname,
};

export default nextConfig;
