import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  async rewrites() {
    return {
      // "/" serve the final single-file MetaSnap app (public/MetaSnap.html).
      // beforeFiles runs before the App Router pages, so the deployed root
      // shows MetaSnap while every other route (e.g. /api/generate) keeps
      // working unchanged.
      beforeFiles: [{ source: "/", destination: "/MetaSnap.html" }],
    };
  },
};

export default nextConfig;
