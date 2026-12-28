"use client";

import { useSyncExternalStore } from "react";
import { IconMonitor, IconMoon, IconSun } from "./icons";
import { useI18n } from "./language";
import type { ThemeChoice } from "./theme-boot";
import { Segmented } from "./ui";

/** What THEME_BOOT left on <html>. */
function watch(changed: () => void) {
  const seen = new MutationObserver(changed);
  seen.observe(document.documentElement, { attributeFilter: ["data-theme", "data-theme-choice"] });
  return () => seen.disconnect();
}

/** For what is drawn by code. Everything else takes its colours from globals.css. */
export const useDark = () => useSyncExternalStore(watch, () => document.documentElement.dataset.theme === "dark", () => false);

const choose = (next: ThemeChoice) => (window as typeof window & { bydTheme?: (choice: ThemeChoice) => void }).bydTheme?.(next);

/** The three choices by name, for Settings. */
export function ThemeSwitch() {
  const { t } = useI18n();
  const choice = useSyncExternalStore<ThemeChoice>(watch, () => (document.documentElement.dataset.themeChoice as ThemeChoice | undefined) ?? "system", () => "system");
  const option = (value: ThemeChoice, Icon: typeof IconSun, name: string) => ({
    value,
    label: (
      <span className="inline-flex items-center gap-1.5">
        <Icon size={14} />
        {name}
      </span>
    ),
  });
  return (
    <Segmented
      label={t("Theme", "Tema")}
      value={choice}
      onChange={choose}
      options={[option("system", IconMonitor, t("System", "Sistema")), option("light", IconSun, t("Light", "Claro")), option("dark", IconMoon, t("Dark", "Escuro"))]}
    />
  );
}

/** From one theme to the other, for the pages before signing in. Going back to the system's is in Settings. */
export function ThemeButton() {
  const { t } = useI18n();
  const dark = useDark();
  const label = dark ? t("Use the light theme", "Usar o tema claro") : t("Use the dark theme", "Usar o tema escuro");
  return (
    <button type="button" onClick={() => choose(dark ? "light" : "dark")} title={label} aria-label={label} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink-2 transition hover:bg-surface-2 hover:text-ink">
      {dark ? <IconSun size={19} /> : <IconMoon size={19} />}
    </button>
  );
}
