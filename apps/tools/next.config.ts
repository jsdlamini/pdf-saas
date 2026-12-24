import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Import the local workspace packages as TypeScript sources; Next.js
  // compiles them through its own pipeline (no build step needed).
  transpilePackages: ["@wiserfiles/shared", "@wiserfiles/ui"],
};

export default nextConfig;
