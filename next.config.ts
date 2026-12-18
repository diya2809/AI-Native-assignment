import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite ships WASM + data files and db-js loads AWS SDK pieces at runtime;
  // keep both as real node_modules instead of bundling them.
  serverExternalPackages: ["@electric-sql/pglite", "@aws-amplifygen3/db-js", "pg"],
  // Every page here is per-user, so there is nothing to prerender.
  // (Cache Components is off; create-next-app enables it by default.)
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
    ];
  },
};

export default nextConfig;
