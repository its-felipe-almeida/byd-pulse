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
      onChange={(next) => (window as typeof window & { bydTheme?: (choice: ThemeChoice) => void }).bydTheme?.(next)}
      options={[option("system", IconMonitor, t("System", "Sistema")), option("light", IconSun, t("Light", "Claro")), option("dark", IconMoon, t("Dark", "Escuro"))]}
    />
  );
}
