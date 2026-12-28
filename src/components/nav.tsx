"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { ADMIN_HINT, VIEW } from "@/lib/auth/admin-hint";
import { track } from "@/lib/analytics/track";
import type { Json } from "@/lib/byd/types";
import { DEMO_COOKIE } from "@/lib/demo-mode";
import { str } from "@/lib/format";
import { PUBLIC_PAGE, pair, type Pair } from "@/lib/i18n/lang";
import { AUTHOR } from "@/lib/site";
import { Title, useI18n } from "./language";
import { IconAdmin, IconBell, IconChart, IconChevron, IconGear, IconLive, IconLogout } from "./icons";
import { ButtonDot } from "./ui";

export type Section = "live" | "history" | "events" | "settings" | "admin";

const SECTIONS: { id: Section; href: string; label: Pair; icon: ReactNode }[] = [
  { id: "live", href: "/home", label: pair("Home", "Home"), icon: <IconLive size={23} /> },
  { id: "history", href: "/history", label: pair("History", "Histórico"), icon: <IconChart size={23} /> },
  { id: "settings", href: "/settings", label: pair("Settings", "Definições"), icon: <IconGear size={23} /> },
];
/** In the menu of the administrator only, between History and Settings. The server refuses the page to everybody else. */
const EVENTS_SECTION: (typeof SECTIONS)[number] = { id: "events", href: "/events", label: pair("Events", "Eventos"), icon: <IconBell size={23} className="text-admin" /> };
const ADMIN_SECTION: (typeof SECTIONS)[number] = { id: "admin", href: "/admin", label: pair("Administration", "Administração"), icon: <IconAdmin size={23} className="text-admin" /> };

const never = () => () => {};
/** Whether to show Administration and Events. The server refuses the pages and their data to everybody else, whatever this says. */
const useHint = (value: string) => useSyncExternalStore(never, () => document.cookie.split("; ").includes(`${ADMIN_HINT}=${value}`), () => false);
export const useAdminHint = () => useHint("1");
/** The administrator is seeing the dashboard as somebody who isn't. The menu shows nothing of it: only Settings does. */
export const useViewing = () => useHint("view");

/** The demonstration, with a made-up car: the server answers nothing else, whatever this says. */
export const useDemo = () => useHint("demo");

/** Leaves the demonstration. A full load drops everything the page already had. */
function leaveDemo(to: string) {
  document.cookie = `${DEMO_COOKIE}=; path=/; max-age=0`;
  window.location.assign(to);
}

/** See the dashboard as anybody else does, or stop. A full reload drops everything the page already had. It ends with the browser. */
export function viewAsOther(on: boolean) {
  document.cookie = `${VIEW}=${on ? "1" : "0"}; path=/; samesite=lax${on ? "" : "; max-age=0"}`;
  window.location.reload();
}

const ADMIN_MENU = [...SECTIONS.slice(0, 2), EVENTS_SECTION, ...SECTIONS.slice(2), ADMIN_SECTION];

/** White sidebar on wide screens; the same links become a bottom dock on phones and tablets. */
function Sidebar({ current }: { current: Section }) {
  const { t, lang } = useI18n();
  const admin = useAdminHint() || current === "admin" || current === "events";
  const sections = admin ? ADMIN_MENU : SECTIONS;
  return (
    <div className="sidebar a-side" style={{ "--d": ".05s" } as CSSProperties}>
      <Link href={PUBLIC_PAGE[lang]} className="logo a-pop" style={{ "--d": ".26s" } as CSSProperties} title={t("About BYD Pulse", "Sobre o BYD Pulse")} aria-label={t("About BYD Pulse", "Sobre o BYD Pulse")}>
        <AppMark />
      </Link>
      <nav aria-label={t("Sections", "Secções")} style={{ "--icons": sections.length } as CSSProperties}>
        {sections.map((s, i) => (
          <Link key={s.id} href={s.href} title={t(s.label)} aria-current={current === s.id ? "page" : undefined} className="a-rise" style={{ "--d": `${0.36 + i * 0.05}s` } as CSSProperties}>
            {s.icon}
            <span className="label">{t(s.label)}</span>
          </Link>
        ))}
      </nav>
      <LogoutButton />
    </div>
  );
}

export function VehicleSelect({ vehicles, vin, onChange }: { vehicles: Json[] | null; vin: string | null; onChange: (vin: string) => void }) {
  const { t } = useI18n();
  if (!vehicles || vehicles.length < 2) return null;
  return (
    <label className="relative">
      <span className="sr-only">{t("Vehicle", "Veículo")}</span>
      <select
        className="h-10 max-w-32 appearance-none truncate rounded-full bg-bar shadow-(--card-shadow) pl-4 pr-8 text-sm font-medium text-ink sm:max-w-56"
        value={vin ?? ""}
        onChange={(e) => {
          track("vehicle_switch");
          onChange(e.target.value);
        }}
      >
        {vehicles.map((v) => (
          <option key={String(v.vin)} value={String(v.vin)}>
            {str(v.autoAlias) ?? str(v.outModelType) ?? String(v.vin)}
          </option>
        ))}
      </select>
      <IconChevron size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-2" />
    </label>
  );
}

/** Original app mark: an electric car on a blue tile. No manufacturer logo or lettering. */
export function AppMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={`shrink-0 ${className}`} aria-hidden>
      <rect width="64" height="64" rx="19" fill="var(--blue)" />
      <path
        fillRule="evenodd"
        d="M14 40v-7.5l4.6-9.2A4 4 0 0 1 22.2 21h19.6a4 4 0 0 1 3.6 2.3L50 32.5V40a3 3 0 0 1-3 3h-1.5v3a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2v-3H24.5v3a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2v-3H17a3 3 0 0 1-3-3ZM20.5 31.5h23L40.4 25H23.6ZM21 34.4a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2ZM43 34.4a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2Z"
        fill="#fff"
      />
    </svg>
  );
}

/** Always on screen in the demonstration: that the car isn't real, and the way to one's own. In the place of the bars that it never needs. */
function DemoBar() {
  const { t } = useI18n();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(82px+env(safe-area-inset-bottom))] z-20 flex justify-center px-3 desk:bottom-4">
      <section aria-label={t("Demonstration", "Demonstração")} className="pop animate-in pointer-events-auto flex items-center gap-3 rounded-full border border-line-strong py-1.5 pl-5 pr-1.5 shadow-pop sm:gap-5" data-testid="demo-bar">
        <p className="text-[13px] leading-tight">
          <span className="font-semibold">{t("Demonstration", "Demonstração")}</span> <span className="text-ink-2 max-sm:block">{t("with a made-up car", "com um carro inventado")}</span>
        </p>
        <Link href="/login" className="btn">
          <span>{t("Sign in", "Entrar")}</span>
          <ButtonDot />
        </Link>
      </section>
    </div>
  );
}

/** Sign out from any page, or leave the demonstration. */
function LogoutButton() {
  const { t, lang } = useI18n();
  const demo = useDemo();
  const [busy, setBusy] = useState(false);
  const name = demo ? t("Leave the demonstration", "Sair da demonstração") : t("Sign out", "Terminar sessão");
  const logout = async () => {
    setBusy(true);
    if (demo) return leaveDemo(PUBLIC_PAGE[lang]);
    track("logout");
    await fetch("/api/auth/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => null);
    // Full reload: drop the live stream and every cached state.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/login");
  };
  return (
    <button
      onClick={logout}
      disabled={busy}
      title={name}
      aria-label={name}
      className="a-rise disabled:opacity-60"
      style={{ "--d": ".7s" } as CSSProperties}
    >
      <IconLogout size={23} />
      <span className="label">{busy ? t("Signing out…", "A sair…") : t("Sign out", "Sair")}</span>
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

// How this page load started, recorded by the first AppHeader of the document (reloads reset it).
let appOpen: { entry: Section; fresh: boolean } | null = null;

/** The page this document was loaded on, and whether that was the first page of this tab (a fresh app open, not a reload). */
export function appOpenInfo(): { entry: Section; fresh: boolean } | null {
  return appOpen;
}

function recordAppOpen(current: Section) {
  if (appOpen || typeof window === "undefined") return;
  let fresh = true;
  try {
    fresh = sessionStorage.getItem("byd-opened") !== "1";
    sessionStorage.setItem("byd-opened", "1");
  } catch {}
  appOpen = { entry: current, fresh };
}

/** Navigation and page header shared by every page. The home page passes the car's name and shows the whole glow. */
export function AppHeader({ current, hello, title = "BYD Pulse", children }: { current: Section; hello?: ReactNode; title?: string; children?: ReactNode }) {
  const { t } = useI18n();
  const demo = useDemo();
  useSessionGuard();
  recordAppOpen(current);
  return (
    <>
      <Title>{current === "live" ? undefined : t(ADMIN_MENU.find((s) => s.id === current)!.label)}</Title>
      {current === "live" ? null : <div className="scene-dim" aria-hidden />}
      <Sidebar current={current} />
      {demo ? <DemoBar /> : null}
      <header className="header">
        <div className="min-w-0">
          <p className="a-rise truncate text-[calc(16*var(--u))] leading-none text-ink-2" style={{ "--d": ".14s" } as CSSProperties}>
            {hello ?? t("Car dashboard", "Painel do carro")}
          </p>
          <p className="a-rise mt-[calc(9*var(--u))] truncate text-[calc(19.5*var(--u))] font-semibold leading-[1.25] tracking-[calc(-.35*var(--u))]" style={{ "--d": ".22s" } as CSSProperties}>
            {title}
          </p>
        </div>
        <div className="tools a-pop" style={{ "--d": ".3s" } as CSSProperties}>
          {children}
        </div>
      </header>
    </>
  );
}

/** Who made this, and that BYD did not. In the footer of every page and under the login form. */
export function Disclaimer() {
  const { t } = useI18n();
  return (
    <>
      <p>{t("BYD Pulse is not an official BYD app and has no connection with the brand.", "O BYD Pulse não é uma aplicação oficial da BYD nem tem qualquer ligação à marca.")}</p>
      <p className="mt-1">
        {t("Developed by", "Desenvolvido por")} {AUTHOR.name} ·{" "}
        <a href={AUTHOR.url} target="_blank" rel="noopener" className="-my-2 inline-block py-2 text-ink-2 underline underline-offset-2 hover:text-ink">
          {new URL(AUTHOR.url).host}
        </a>
      </p>
    </>
  );
}

export function Footer() {
  const { t, lang } = useI18n();
  const demo = useDemo();
  return (
    <footer className={`page mx-auto w-full max-w-7xl px-4 pt-4 text-xs text-ink-3 sm:px-6 desk:max-w-none ${demo ? "pb-40 desk:pb-24" : "pb-28 desk:pb-8"}`}>
      <Disclaimer />
      <p className="mt-1">{t("The data comes from BYD's cloud, a few minutes late.", "Os dados vêm da nuvem da BYD, com atraso de alguns minutos.")}</p>
      <p className="mt-1">
        <Link href={PUBLIC_PAGE[lang]} className="-my-2 inline-block py-2 text-ink-2 underline underline-offset-2 hover:text-ink">
          {t("About BYD Pulse", "Sobre o BYD Pulse")}
        </Link>
      </p>
    </footer>
  );
}
