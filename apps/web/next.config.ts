import type { NextConfig } from "next";

import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

const nextConfig: NextConfig = {
  // Monorepo: trace server files from the repo root so serverless bundles (Vercel) include the
  // public deployment config and the committed evidence snapshot read at runtime by @exodus-arena/core.
  outputFileTracingRoot: repo,
  outputFileTracingIncludes: {
    "/*": ["../../config/testnet.json", "../../config/evidence-snapshot.json"],
    "/**/*": ["../../config/testnet.json", "../../config/evidence-snapshot.json"],
  },
  // @exodus-arena/core ships TypeScript source (server-only: SQLite, keys); compile it with the app.
  transpilePackages: ["@exodus-arena/core"],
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
