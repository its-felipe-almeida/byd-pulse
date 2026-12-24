import type { Metadata, Viewport } from "next";
import { Inter, Inter_Tight } from "next/font/google";
import { cookies } from "next/headers";
import { AnalyticsRoot } from "@/components/analytics";
import { LanguageProvider } from "@/components/language";
import { Scene } from "@/components/scene";
import { PRIVATE_BOOT } from "@/components/privacy-boot";
import { LANG_COOKIE, LOCALE, asLang, pair, type Lang } from "@/lib/i18n/lang";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const interTight = Inter_Tight({
  variable: "--font-inter-tight",
  weight: "500",
  subsets: ["latin"],
});

const DESCRIPTION = pair("State, charging, consumption and history of your BYD, from BYD's cloud.", "Estado, carregamento, consumo e histórico do teu BYD, a partir da nuvem da BYD.");

/** Every page waits for this browser's language, so that it is never painted in the other one first. */
export const instant = false;
const language = async (): Promise<Lang> => asLang((await cookies()).get(LANG_COOKIE)?.value);

/** The title is in the pages (Title in components/language.tsx), because it changes with the language. */
export async function generateMetadata(): Promise<Metadata> {
  const lang = await language();
  return {
    description: DESCRIPTION[lang],
    applicationName: "BYD Pulse",
    manifest: `/manifest.webmanifest?lang=${lang}`,
    appleWebApp: { capable: true, title: "BYD Pulse", statusBarStyle: "black-translucent" },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#04121b",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const lang = await language();
  return (
    <html
      lang={LOCALE[lang]}
      className={`${inter.variable} ${interTight.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: PRIVATE_BOOT }} />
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
