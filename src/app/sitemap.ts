import type { MetadataRoute } from "next";
import { LANGS, PUBLIC_PAGE } from "@/lib/i18n/lang";
import { ALTERNATES, SITE } from "@/lib/site";

/** Only the public page, at the address of each language. */
export default function sitemap(): MetadataRoute.Sitemap {
  const languages = Object.fromEntries(Object.entries(ALTERNATES).map(([lang, path]) => [lang, SITE + path]));
  return LANGS.map((l) => ({ url: SITE + PUBLIC_PAGE[l.value], alternates: { languages } }));
}
