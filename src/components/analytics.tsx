"use client";

import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { ANALYTICS, applyConsent, consent, onConsentChange, setConsent, trackPage, type Consent } from "@/lib/analytics/track";
import { useI18n } from "./language";
import { useDemo } from "./nav";

/**
 * This browser's answer. "pending" on the server and for a moment in every page load, before it can be read: it is
 * not an answer, so nothing may be asked, started or erased because of it.
 */
export function useConsent(): Consent | "pending" {
  return useSyncExternalStore<Consent | "pending">(onConsentChange, consent, () => "pending");
}

const BUTTON = "h-11 flex-1 rounded-lg px-4 text-sm font-semibold text-ink ring-1 ring-inset ring-line-strong transition hover:bg-surface-2 sm:h-10 sm:flex-none";

/** In the root layout: counts the pages shown and, until answered, asks whether it may. */
export function AnalyticsRoot() {
  const { t } = useI18n();
  const pathname = usePathname();
  const answer = useConsent();
  const demo = useDemo();
  useEffect(() => {
    if (answer === "unknown" || answer === "pending") return;
    applyConsent(answer === "granted");
    if (answer === "granted") trackPage();
  }, [pathname, answer]);

  // Not over the login form or the public page: it is asked after signing in. Settings has the same choice in a card, and its save bar uses this place, as the demonstration's own bar does.
  if (!ANALYTICS || answer !== "unknown" || demo || pathname === "/" || pathname === "/pt" || pathname === "/login" || pathname === "/settings") return null;
  return (
    <div className="fixed inset-x-0 bottom-[calc(82px+env(safe-area-inset-bottom))] z-30 px-3 desk:bottom-4">
      <section aria-label={t("Usage statistics", "Estatísticas de utilização")} className="pop animate-in mx-auto flex max-w-3xl flex-col gap-3 rounded-2xl border border-line-strong p-4 sm:flex-row sm:items-center sm:gap-5">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{t("May we count how you use the dashboard?", "Podemos contar como usas o painel?")}</p>
          <p className="mt-1 text-xs leading-snug text-ink-2">
            {t("With Google Analytics, which uses cookies, to know which pages and buttons are useful. Your e-mail and the car's data, such as the number plate, the VIN and the location, are never sent. You can change your mind in Settings.", "Com o Google Analytics, que usa cookies, para saber que páginas e botões são úteis. O teu e-mail e os dados do carro, como a matrícula, o VIN e a localização, nunca são enviados. Podes mudar de ideias em Definições.")}
          </p>
        </div>
        {/* Same look on purpose: refusing is as easy as accepting. */}
        <div className="flex shrink-0 gap-2">
          <button className={BUTTON} onClick={() => setConsent(false)}>
            {t("Decline", "Recusar")}
          </button>
          <button className={BUTTON} onClick={() => setConsent(true)}>
            {t("Accept", "Aceitar")}
          </button>
        </div>
      </section>
    </div>
  );
}
