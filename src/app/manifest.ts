import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "BYD Pulse",
    short_name: "BYD Pulse",
    description: "Estado, carregamento, consumo e histórico do seu BYD.",
    start_url: "/home",
    display: "standalone",
    background_color: "#04121b",
    theme_color: "#04121b",
    lang: "pt-PT",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
