import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // @orbit/core ships TypeScript source (server-only: SQLite, keys); compile it with the app.
  transpilePackages: ["@orbit/core"],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
