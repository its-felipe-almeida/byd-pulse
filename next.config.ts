import type { NextConfig } from "next";

const dev = process.env.NODE_ENV === "development";

/**
 * What a page may load and where it may send data: this server, the map tiles
 * and the car's photo from BYD. Inline scripts stay allowed because the pages
 * are prerendered and cannot carry a nonce per request; React escapes the data.
 */
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://tile.openstreetmap.org https://*.byd.auto",
  "font-src 'self'",
  `connect-src 'self'${dev ? " ws: wss:" : ""}`,
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: CSP },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          // The map tiles need the origin; no other site gets the page's address.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
        ],
      },
      // Personal data: never kept by the browser or anything in between.
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ];
  },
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
