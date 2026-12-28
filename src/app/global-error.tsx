"use client";

import { useSyncExternalStore } from "react";
import { useDark } from "@/components/theme";
import { PAGE_COLOR } from "@/components/theme-boot";
import { i18n } from "@/lib/i18n";
import { DEFAULT_LANG, LANG_COOKIE, LOCALE, pickLang } from "@/lib/i18n/lang";

const never = () => () => {};
const saved = () => pickLang(document.cookie.split("; ").find((c) => c.startsWith(`${LANG_COOKIE}=`))?.slice(LANG_COOKIE.length + 1), navigator.languages.join(","));

/** Only when the layout itself breaks. It takes its place, so it has no styles and no LanguageProvider. */
export default function GlobalError() {
  const lang = useSyncExternalStore(never, saved, () => DEFAULT_LANG);
  const dark = useDark();
  const { t } = i18n(lang);
  return (
    <html lang={LOCALE[lang]} data-theme={dark ? "dark" : "light"}>
      <body style={{ background: dark ? PAGE_COLOR.dark : PAGE_COLOR.light, color: dark ? "#f3f7ff" : "#0b1d3a", fontFamily: "system-ui, sans-serif", minHeight: "100vh", margin: 0, display: "grid", placeItems: "center", textAlign: "center", padding: 16 }}>
        <title>BYD Pulse</title>
        <main>
          <h1>{t("Something went wrong", "Algo correu mal")}</h1>
          <p>{t("The dashboard couldn't be shown. Your data is not affected.", "Não foi possível mostrar o painel. Os teus dados não foram afetados.")}</p>
          <button onClick={() => window.location.reload()} style={{ font: "inherit", padding: "10px 20px", borderRadius: 999, border: 0, background: dark ? "#fff" : "#0b1d3a", color: dark ? "#0b1d3a" : "#fff", cursor: "pointer" }}>
            {t("Try again", "Tentar de novo")}
          </button>
        </main>
      </body>
    </html>
  );
}
