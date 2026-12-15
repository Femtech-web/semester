import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["semester-escrow", "semester-engine"],
  outputFileTracingRoot: new URL("../..", import.meta.url).pathname,
};

export default nextConfig;
