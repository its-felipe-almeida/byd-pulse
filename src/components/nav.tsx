"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import type { Json } from "@/lib/byd/types";
import { str } from "@/lib/format";
import { IconBell, IconGear, IconLogout, IconChart, IconChevron, IconLive, IconMonitor, IconMoon, IconSun } from "./icons";

type Theme = "system" | "light" | "dark";
export type Section = "live" | "history" | "events" | "settings";

function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("system");
  useEffect(() => {
    const saved = localStorage.getItem("theme");
    // Sync with the value the inline head script already applied.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved === "light" || saved === "dark") setTheme(saved);
  }, []);
  const next: Record<Theme, Theme> = { system: "light", light: "dark", dark: "system" };
  const label: Record<Theme, string> = { system: "Tema: automático", light: "Tema: claro", dark: "Tema: escuro" };
  const cycle = () => {
    const t = next[theme];
    setTheme(t);
    if (t === "system") {
      localStorage.removeItem("theme");
      document.documentElement.removeAttribute("data-theme");
    } else {
      localStorage.setItem("theme", t);
      document.documentElement.setAttribute("data-theme", t);
    }
  };
  return (
    <button
      onClick={cycle}
      title={label[theme]}
      aria-label={`${label[theme]}. Mudar tema`}
      className="grid h-9 w-9 place-items-center rounded-lg text-ink-2 ring-1 ring-inset ring-line transition hover:bg-surface-2 hover:text-ink"
    >
      {theme === "light" ? <IconSun /> : theme === "dark" ? <IconMoon /> : <IconMonitor />}
    </button>
  );
}

/** Mobile: the sections move to a bottom tab bar, like a native app. */
function BottomTabs({ current }: { current: Section }) {
  const item = (href: string, label: string, icon: ReactNode, active: boolean) => (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex flex-1 flex-col items-center gap-1 py-2 text-[11px] font-medium transition ${active ? "text-accent" : "text-ink-2"}`}
    >
      {icon}
      {label}
    </Link>
  );
  return (
    <nav
      aria-label="Secções"
      className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-[var(--header)] pb-[env(safe-area-inset-bottom)] backdrop-blur-xl backdrop-saturate-150 sm:hidden"
    >
      {item("/home", "Agora", <IconLive size={20} />, current === "live")}
      {item("/history", "Histórico", <IconChart size={20} />, current === "history")}
      {item("/events", "Eventos", <IconBell size={20} />, current === "events")}
      {item("/settings", "Definições", <IconGear size={20} />, current === "settings")}
    </nav>
  );
}

function Tabs({ current }: { current: Section }) {
  const item = (href: string, label: string, icon: ReactNode, active: boolean) => (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition ${active ? "bg-surface-1 text-ink shadow-sm ring-1 ring-line" : "text-ink-2 hover:text-ink"}`}
    >
      <span className={active ? "text-accent" : ""}>{icon}</span>
      {label}
    </Link>
  );
  return (
    <nav aria-label="Secções" className="hidden rounded-xl bg-surface-2 p-1 ring-1 ring-inset ring-line sm:flex">
      {item("/home", "Agora", <IconLive size={16} />, current === "live")}
      {item("/history", "Histórico", <IconChart size={16} />, current === "history")}
      {item("/events", "Eventos", <IconBell size={16} />, current === "events")}
      {item("/settings", "Definições", <IconGear size={16} />, current === "settings")}
    </nav>
  );
}

export function VehicleSelect({ vehicles, vin, onChange }: { vehicles: Json[] | null; vin: string | null; onChange: (vin: string) => void }) {
  if (!vehicles || vehicles.length < 2) return null;
  return (
    <label className="relative">
      <span className="sr-only">Veículo</span>
      <select
        className="h-9 appearance-none rounded-lg bg-surface-1 pl-3 pr-8 text-sm font-medium text-ink ring-1 ring-inset ring-line"
        value={vin ?? ""}
        onChange={(e) => onChange(e.target.value)}
      >
        {vehicles.map((v) => (
          <option key={String(v.vin)} value={String(v.vin)}>
            {str(v.autoAlias) ?? str(v.outModelType) ?? String(v.vin)}
          </option>
        ))}
      </select>
      <IconChevron size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-2" />
    </label>
  );
}

/** Original app mark: an electric car on a gradient tile. No manufacturer logo or lettering. */
export function AppMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={`shrink-0 drop-shadow-sm ${className}`} aria-hidden>
      <defs>
        <linearGradient id="app-mark" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#22c3a6" />
          <stop offset="1" stopColor="#1f6fd1" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#app-mark)" />
      <path
        d="M14 40v-7.5l4.6-9.2A4 4 0 0 1 22.2 21h19.6a4 4 0 0 1 3.6 2.3L50 32.5V40a3 3 0 0 1-3 3h-1.5v3a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2v-3H24.5v3a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2v-3H17a3 3 0 0 1-3-3Z"
        fill="#fff"
      />
      <path d="M20.5 31.5 23.6 25h16.8l3.1 6.5Z" fill="#1f6fd1" opacity=".9" />
      <circle cx="21" cy="37" r="2.6" fill="#1f6fd1" />
      <circle cx="43" cy="37" r="2.6" fill="#1f6fd1" />
      <path d="M33.5 26.2 29 32.5h3.2l-1 4.3 4.6-6.4h-3.3l1-4.2Z" fill="#fff" />
    </svg>
  );
}

function Brand() {
  return (
    <Link href="/home" className="flex items-center gap-2.5" aria-label="BYD Pulse, início">
      <AppMark className="h-8 w-8" />
      <span className="hidden whitespace-nowrap text-[15px] font-semibold tracking-tight text-ink min-[400px]:inline">BYD Pulse</span>
    </Link>
  );
}

/** Sign out from any page. */
function LogoutButton() {
  const [busy, setBusy] = useState(false);
  const logout = async () => {
    setBusy(true);
    await fetch("/api/auth/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => null);
    // Full reload: drop the live stream and every cached state.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/login");
  };
  return (
    <button
      onClick={logout}
      disabled={busy}
      title="Terminar sessão"
      aria-label="Terminar sessão"
      className="flex h-9 items-center gap-2 rounded-lg px-2.5 text-sm font-medium text-ink-2 ring-1 ring-inset ring-line transition hover:bg-surface-2 hover:text-ink disabled:opacity-60"
    >
      <IconLogout size={16} />
      <span className="hidden md:inline">{busy ? "A sair…" : "Sair"}</span>
    </button>
  );
}

/** When the session ends, any API call answers 401 { login: true }: go to the login page. */
function useSessionGuard() {
  useEffect(() => {
    const w = window as typeof window & { __bydGuard?: boolean };
    if (w.__bydGuard) return;
    w.__bydGuard = true;
    const original = window.fetch.bind(window);
    window.fetch = async (...args) => {
      const res = await original(...args);
      if (res.status === 401 && res.headers.get("content-type")?.includes("json")) {
        const body = (await res.clone().json().catch(() => null)) as { login?: boolean } | null;
        // A full reload on purpose: it drops every open stream and state.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        if (body?.login) window.location.href = `/login?next=${encodeURIComponent(location.pathname)}`;
      }
      return res;
    };
  }, []);
}

/** Sticky app header shared by every page. */
export function AppHeader({ current, children }: { current: Section; children?: ReactNode }) {
  useSessionGuard();
  return (
    <>
    <header className="sticky top-0 z-30 border-b border-line bg-[var(--header)] pt-[env(safe-area-inset-top)] backdrop-blur-xl backdrop-saturate-150">
      <div className="mx-auto flex h-14 w-full max-w-7xl items-center justify-between gap-2 px-4 sm:h-16 sm:gap-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-4 sm:gap-6">
          <Brand />
          <Tabs current={current} />
        </div>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {children}
          <ThemeToggle />
          <LogoutButton />
        </div>
      </div>
    </header>
    <BottomTabs current={current} />
    </>
  );
}

export function Footer() {
  return (
    <footer className="mx-auto w-full max-w-7xl px-4 pb-24 pt-4 text-xs text-ink-3 sm:px-6 sm:pb-10">
      Painel não oficial. Dados da nuvem BYD, com atraso de alguns minutos. Não é afiliado à BYD.
    </footer>
  );
}
