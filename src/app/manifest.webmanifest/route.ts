import { LOCALE, asLang, pair } from "@/lib/i18n/lang";

const DESCRIPTION = pair("State, charging, consumption and history of your BYD.", "Estado, carregamento, consumo e histórico do teu BYD.");

/** The installed app's name and icons. Browsers ask for it without cookies, so the layout puts the language in the address. */
export function GET(req: Request) {
  const lang = asLang(new URL(req.url).searchParams.get("lang"));
  const manifest = {
    name: "BYD Pulse",
    short_name: "BYD Pulse",
    description: DESCRIPTION[lang],
    id: "/home",
    start_url: "/home",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    lang: LOCALE[lang],
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      // Without the rounded corners, for Android to cut in the phone's own shape.
      { src: "/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
  return new Response(JSON.stringify(manifest), { headers: { "Content-Type": "application/manifest+json" } });
}
