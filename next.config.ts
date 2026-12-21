import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // The white-box AES tables are read from disk at runtime.
  outputFileTracingIncludes: { "/api/**": ["./data/bangcle_tables.bin"] },
  partialPrefetching: true,
  // Pages used Portuguese addresses before; keep old links and bookmarks working.
  async redirects() {
    return [
      { source: "/historico", destination: "/history", permanent: true },
      { source: "/eventos", destination: "/events", permanent: true },
      { source: "/definicoes", destination: "/settings", permanent: true },
      { source: "/configuracoes", destination: "/settings", permanent: true },
      { source: "/", destination: "/home", permanent: false },
      { source: "/now", destination: "/home", permanent: false },
      { source: "/agora", destination: "/home", permanent: false },
    ];
  },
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
