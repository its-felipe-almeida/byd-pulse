"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { i18n, type I18n } from "@/lib/i18n";
import { LANG_COOKIE, LANG_SECONDS, LANGS, LOCALE, asLang, type Lang } from "@/lib/i18n/lang";
import { Segmented } from "./ui";

const Language = createContext<{ i: I18n; choose: (lang: Lang) => void } | null>(null);

function useLanguage() {
  const value = useContext(Language);
  if (!value) throw new Error("LanguageProvider missing");
  return value;
}

/** Texts and formats in the language of the page. */
export const useI18n = (): I18n => useLanguage().i;

let saving: Promise<unknown> = Promise.resolve();

/** In the root layout. `lang` is what the server read from the cookie, so the first thing painted is already right. */
export function LanguageProvider({ lang: initial, children }: { lang: Lang; children: ReactNode }) {
  const [lang, setLang] = useState(initial);
  // Another tab may have changed it: coming back to this one follows, like a reload would.
  useEffect(() => {
    const follow = () => {
      const saved = document.cookie.split("; ").find((c) => c.startsWith(`${LANG_COOKIE}=`));
      if (document.visibilityState === "visible" && saved) setLang(asLang(saved.slice(LANG_COOKIE.length + 1)));
    };
    document.addEventListener("visibilitychange", follow);
    return () => document.removeEventListener("visibilitychange", follow);
  }, []);
  useEffect(() => {
    document.documentElement.lang = LOCALE[lang];
  }, [lang]);

  const choose = useCallback((next: Lang) => {
    setLang(next);
    const secure = location.protocol === "https:" ? "; secure" : "";
    document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=${LANG_SECONDS}; samesite=lax${secure}`;
    // Safari forgets after a week a cookie that the page itself wrote: the server writes the same one again.
    // One at a time: the answer to an earlier choice, arriving late, would put it back.
    saving = saving.then(() => fetch("/api/language", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lang: next }) })).catch(() => {});
  }, []);

  const value = useMemo(() => ({ i: i18n(lang), choose }), [lang, choose]);
  return <Language.Provider value={value}>{children}</Language.Provider>;
}

/** The two languages by name, for the login page and Settings, or by code where there is little room. */
export function LanguageSwitch({ short }: { short?: boolean }) {
  const { i, choose } = useLanguage();
  return <Segmented label={i.t("Language", "Idioma")} value={i.lang} onChange={choose} options={short ? LANGS.map((l) => ({ value: l.value, label: <abbr title={l.label} className="no-underline">{l.value.toUpperCase()}</abbr> })) : LANGS} />;
}

/** The browser tab's title. In the page and not in Next's metadata, so that it follows the language at once. */
export function Title({ children }: { children?: string }) {
  return <title>{children ? `${children} · BYD Pulse` : "BYD Pulse"}</title>;
}
