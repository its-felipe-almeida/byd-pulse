"use client";

import type { ReactNode } from "react";
import type { Pair } from "@/lib/i18n/lang";
import { LanguageSwitch, Title, useI18n } from "./language";
import { AppMark, Disclaimer } from "./nav";

export const MESSAGE_BUTTON = "h-11 rounded-xl bg-accent px-5 text-[15px] font-semibold text-accent-ink transition hover:brightness-105 inline-flex items-center";

/** A page that only says something and offers a way out: address not found, unexpected error. */
export function MessagePage({ title, text, children }: { title: Pair; text: Pair; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <Title>{t(title)}</Title>
      <div className="scene-dim scene-dim-light" aria-hidden />
      <div className="flex w-full max-w-md flex-col items-center text-center">
        <AppMark className="h-14 w-14" />
        <h1 className="mt-5 text-2xl font-semibold tracking-tight">{t(title)}</h1>
        <p className="mb-6 mt-1.5 text-sm text-ink-2">{t(text)}</p>
        {children}
        <div className="mt-8">
          <LanguageSwitch />
        </div>
        <footer className="mt-5 px-1 text-xs text-ink-3">
          <Disclaimer />
        </footer>
      </div>
    </main>
  );
}
