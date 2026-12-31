import type { Metadata, Viewport } from "next";
import { Inter_Tight } from "next/font/google";
import { cookies, headers } from "next/headers";
import { AnalyticsRoot } from "@/components/analytics";
import { LanguageProvider } from "@/components/language";
import { Scene } from "@/components/scene";
import { HERO_BOOT } from "@/components/hero-boot";
import { INSTALL_BOOT } from "@/components/install-boot";
import { PRIVATE_BOOT } from "@/components/privacy-boot";
import { THEME_BOOT } from "@/components/theme-boot";
import { LANG_COOKIE, LOCALE, PAGE_LANG, isLang, pair, pickLang, type Lang } from "@/lib/i18n/lang";
import { SITE, shareCard } from "@/lib/site";
import "./globals.css";

const interTight = Inter_Tight({
  variable: "--font-inter-tight",
  subsets: ["latin"],
});

const DESCRIPTION = pair("State, charging, consumption and history of your BYD, from BYD's cloud.", "Estado, carregamento, consumo e histórico do teu BYD, a partir da nuvem da BYD.");

/** Every page waits for this browser's language, so that it is never painted in the other one first. */
export const instant = false;
async function language(): Promise<Lang> {
  const [saved, sent] = [await cookies(), await headers()];
  const page = sent.get(PAGE_LANG);
  return isLang(page) ? page : pickLang(saved.get(LANG_COOKIE)?.value, sent.get("accept-language"));
}

/**
 * The title is in the pages (Title in components/language.tsx), because it changes with the language.
 * Search engines keep only the public page, which says so in its own metadata (lib/site.ts).
 */
export async function generateMetadata(): Promise<Metadata> {
  const lang = await language();
  return {
    metadataBase: new URL(SITE),
    description: DESCRIPTION[lang],
    robots: { index: false },
    ...shareCard(lang),
    applicationName: "BYD Pulse",
    manifest: `/manifest.webmanifest?lang=${lang}`,
    appleWebApp: { capable: true, title: "BYD Pulse", statusBarStyle: "default" },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const lang = await language();
  return (
    <html
      lang={LOCALE[lang]}
      className={`${interTight.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
        <script dangerouslySetInnerHTML={{ __html: PRIVATE_BOOT }} />
        <script dangerouslySetInnerHTML={{ __html: HERO_BOOT }} />
        <script dangerouslySetInnerHTML={{ __html: INSTALL_BOOT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <Scene />
        <LanguageProvider lang={lang}>
          {children}
          <AnalyticsRoot />
        </LanguageProvider>
      </body>
    </html>
  );
}
