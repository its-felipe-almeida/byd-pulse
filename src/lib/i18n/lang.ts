/**
 * The two languages of the dashboard. Every text a person can read exists in both, written side by side:
 * t("English", "Português") in a page, pair("English", "Português") outside one. tests/i18n.test.mjs refuses a text
 * that is only in one of them. No imports here: the server, the browser and the tests all use this file.
 */
export type Lang = "en" | "pt";

export interface Pair {
  en: string;
  pt: string;
}
export const pair = (en: string, pt: string): Pair => ({ en, pt });

/** For whoever has not chosen and whose browser asks for neither language. */
export const DEFAULT_LANG: Lang = "en";

/** In their own language, so that each person finds theirs whatever is on screen. */
export const LANGS: { value: Lang; label: string }[] = [
  { value: "en", label: "English" },
  { value: "pt", label: "Português" },
];

/** Dates, numbers and the lang attribute. British English: day before month and a 24-hour clock. */
export const LOCALE: Record<Lang, string> = { en: "en-GB", pt: "pt-PT" };

/** This browser's choice. A cookie, so that the server already sends the page in the right language. */
export const LANG_COOKIE = "byd_lang";
/** The longest a browser keeps a cookie. */
export const LANG_SECONDS = 400 * 86_400;

export const isLang = (v: unknown): v is Lang => v === "en" || v === "pt";
export const asLang = (v: unknown): Lang => (isLang(v) ? v : DEFAULT_LANG);

/** The first of the two that the browser prefers. `accept` is its Accept-Language, such as "pt-BR,pt;q=0.9,en;q=0.8". */
export function browserLang(accept: string | null | undefined): Lang {
  const wanted = (accept ?? "").split(",").map((part) => {
    const [tag, ...rest] = part.trim().toLowerCase().split(";");
    const q = rest.map((r) => /^\s*q=([\d.]+)/.exec(r)?.[1]).find(Boolean);
    return { lang: tag.split("-")[0], q: q === undefined ? 1 : Number(q) };
  });
  return asLang(wanted.filter((w) => isLang(w.lang) && w.q > 0).sort((a, b) => b.q - a.q)[0]?.lang);
}

/** The language of a page: the one saved in this browser or, without a choice, the browser's own. */
export const pickLang = (saved: unknown, accept: string | null | undefined): Lang => (isLang(saved) ? saved : browserLang(accept));

/** The public page has an address for each language, because search engines keep one language per address. */
export const PUBLIC_PAGE: Record<Lang, string> = { en: "/", pt: "/pt" };
/** Set by proxy.ts on the request for a public page: its address decides the language. */
export const PAGE_LANG = "x-byd-page-lang";
/** Set by proxy.ts in the same way when the visitor of a public page is signed in: its buttons then lead to the dashboard. */
export const PAGE_SIGNED_IN = "x-byd-signed-in";
