import type { Metadata } from "next";
import { LANGS, LOCALE, PUBLIC_PAGE, pair, type Lang } from "./i18n/lang.ts";

/** What search engines and shared links show. See "Search engines" in docs/architecture.md. */

/** Where the code is, for whoever wants to read it or run it. */
export const SOURCE_CODE = "https://github.com/its-felipe-almeida/byd-pulse";

/** The published address. Search engines need full addresses, the same ones whichever server answers. */
export const SITE = "https://bydpulse.vercel.app";

/** Before " · BYD Pulse", in the tab and in search results. */
export const PUBLIC_TITLE = pair("Charges, trips and costs of your BYD", "Cargas, viagens e custos do teu BYD");
const DESCRIPTION = pair(
  "See your BYD's battery, range and location, and keep a history of charges and trips with consumption and cost. Free and unofficial, in your browser.",
  "Vê a bateria, a autonomia e a localização do teu BYD e guarda as cargas e as viagens, com o consumo e o custo. Grátis, não oficial e no browser.",
);
const PICTURE_ALT = pair("BYD Pulse on a phone, next to its name and what it does.", "O BYD Pulse num telemóvel, ao lado do nome e do que faz.");

/** The card that chats and social networks draw for a link. */
export function shareCard(lang: Lang): Metadata {
  const title = `BYD Pulse · ${PUBLIC_TITLE[lang]}`;
  const description = DESCRIPTION[lang];
  const images = [{ url: `/share-${lang}.jpg`, width: 1200, height: 630, alt: PICTURE_ALT[lang] }];
  return {
    openGraph: {
      type: "website",
      siteName: "BYD Pulse",
      title,
      description,
      url: PUBLIC_PAGE[lang],
      locale: LOCALE[lang].replace("-", "_"),
      alternateLocale: LANGS.filter((l) => l.value !== lang).map((l) => LOCALE[l.value].replace("-", "_")),
      images,
    },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

/** The two addresses of the public page. Whoever wants another language gets the one that picks by itself. */
export const ALTERNATES = { ...PUBLIC_PAGE, "x-default": PUBLIC_PAGE.en };

export const publicMetadata = (lang: Lang): Metadata => ({
  description: DESCRIPTION[lang],
  alternates: { canonical: PUBLIC_PAGE[lang], languages: ALTERNATES },
  robots: { index: true, follow: true, "max-image-preview": "large" },
  ...shareCard(lang),
});

/** The same facts in the form search engines read (schema.org). Only what the page itself says. */
export function structuredData(lang: Lang) {
  const site = { "@type": "WebSite", "@id": `${SITE}/#site`, name: "BYD Pulse", url: `${SITE}/`, inLanguage: LANGS.map((l) => LOCALE[l.value]) };
  const app = {
    "@type": "WebApplication",
    "@id": `${SITE}/#app`,
    name: "BYD Pulse",
    url: `${SITE}${PUBLIC_PAGE[lang]}`,
    description: DESCRIPTION[lang],
    image: `${SITE}/share-${lang}.jpg`,
    applicationCategory: "UtilitiesApplication",
    operatingSystem: "Any",
    inLanguage: LOCALE[lang],
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: 0, priceCurrency: "EUR" },
    author: { "@type": "Person", name: "Felipe Almeida", url: "https://felipealmeida.xyz/" },
    isPartOf: { "@id": site["@id"] },
  };
  return { "@context": "https://schema.org", "@graph": [site, app] };
}
