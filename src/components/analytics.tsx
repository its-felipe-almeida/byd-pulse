"use client";

import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { ANALYTICS, applyConsent, consent, onConsentChange, setConsent, trackPage, type Consent } from "@/lib/analytics/track";

/** This browser's answer; "denied" while rendering on the server, so nothing about it flashes on screen. */
export function useConsent(): Consent {
  return useSyncExternalStore(onConsentChange, consent, () => "denied");
}

const BUTTON = "h-11 flex-1 rounded-lg px-4 text-sm font-semibold text-ink ring-1 ring-inset ring-line-strong transition hover:bg-surface-2 sm:h-10 sm:flex-none";

/** In the root layout: counts the pages shown and, until answered, asks whether it may. */
export function AnalyticsRoot() {
  const pathname = usePathname();
  const answer = useConsent();
  useEffect(() => {
    if (answer === "unknown") return;
    applyConsent(answer === "granted");
    if (answer === "granted") trackPage();
  }, [pathname, answer]);

  // Not over the login form. Definições has the same choice in a card, and its save bar uses this place.
  if (!ANALYTICS || answer !== "unknown" || pathname === "/login" || pathname === "/settings") return null;
  return (
    <div className="fixed inset-x-0 bottom-[calc(82px+env(safe-area-inset-bottom))] z-30 px-3 desk:bottom-4">
      <section aria-label="Estatísticas de utilização" className="pop animate-in mx-auto flex max-w-3xl flex-col gap-3 rounded-2xl border border-line-strong p-4 sm:flex-row sm:items-center sm:gap-5">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Podemos contar como usas o painel?</p>
          <p className="mt-1 text-xs leading-snug text-ink-2">
            Com o Google Analytics, que usa cookies, para saber que páginas e botões são úteis. O teu e-mail e os dados do carro, como a matrícula, o VIN e a localização, nunca são enviados. Podes
            mudar de ideias em Definições.
          </p>
        </div>
        {/* Same look on purpose: refusing is as easy as accepting. */}
        <div className="flex shrink-0 gap-2">
          <button className={BUTTON} onClick={() => setConsent(false)}>
            Recusar
          </button>
          <button className={BUTTON} onClick={() => setConsent(true)}>
            Aceitar
          </button>
        </div>
      </section>
    </div>
  );
}
