"use client";

import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { ANALYTICS, applyConsent, consent, onConsentChange, setConsent, trackPage, type Consent } from "@/lib/analytics/track";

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
  const pathname = usePathname();
  const answer = useConsent();
  useEffect(() => {
    if (answer === "unknown" || answer === "pending") return;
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
            Com o Google Analytics, que usa cookies, para saber que páginas e botões são úteis. As visitas ficam ligadas a um código da tua conta, que só o administrador do painel sabe que é teu. O teu e-mail e os dados do carro, como a matrícula, o VIN e a localização, nunca são enviados. Podes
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
