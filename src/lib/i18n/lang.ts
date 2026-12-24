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

/** For who has not chosen yet. */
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
