import type { Metadata, Viewport } from "next";
import { Inter, Inter_Tight } from "next/font/google";
import { AnalyticsRoot } from "@/components/analytics";
import { Scene } from "@/components/scene";
import { PRIVATE_BOOT } from "@/components/privacy-boot";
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

export const metadata: Metadata = {
  title: { default: "BYD Pulse", template: "%s · BYD Pulse" },
  description: "Estado, carregamento, consumo e histórico do teu BYD, a partir da nuvem da BYD.",
  applicationName: "BYD Pulse",
  appleWebApp: { capable: true, title: "BYD Pulse", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#04121b",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-PT"
      className={`${inter.variable} ${interTight.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: PRIVATE_BOOT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <Scene />
        {children}
        <AnalyticsRoot />
      </body>
    </html>
  );
}
