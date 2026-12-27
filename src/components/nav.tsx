"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { ADMIN_HINT, VIEW } from "@/lib/auth/admin-hint";
import { track } from "@/lib/analytics/track";
import type { Json } from "@/lib/byd/types";
import { str } from "@/lib/format";
import { pair, type Pair } from "@/lib/i18n/lang";
import { Title, useI18n } from "./language";
import { IconAdmin, IconBell, IconChart, IconChevron, IconGear, IconLive, IconLogout } from "./icons";

export type Section = "live" | "history" | "events" | "settings" | "admin";

const SECTIONS: { id: Section; href: string; label: Pair; icon: ReactNode }[] = [
  { id: "live", href: "/home", label: pair("Now", "Agora"), icon: <IconLive size={23} /> },
  { id: "history", href: "/history", label: pair("History", "Histórico"), icon: <IconChart size={23} /> },
  { id: "events", href: "/events", label: pair("Events", "Eventos"), icon: <IconBell size={23} /> },
  { id: "settings", href: "/settings", label: pair("Settings", "Definições"), icon: <IconGear size={23} /> },
];
const ADMIN_SECTION: (typeof SECTIONS)[number] = { id: "admin", href: "/admin", label: pair("Administration", "Administração"), icon: <IconAdmin size={23} className="text-[#c9b3ff]" /> };

const never = () => () => {};
/** Whether to show Administração. The server refuses the page and its data to everybody else, whatever this says. */
const useHint = (value: string) => useSyncExternalStore(never, () => document.cookie.split("; ").includes(`${ADMIN_HINT}=${value}`), () => false);
export const useAdminHint = () => useHint("1");
/** The administrator is seeing the dashboard as somebody who isn't. */
export const useViewing = () => useHint("view");

/** See the dashboard as anybody else does, or stop. A full reload drops everything the page already had. It ends with the browser. */
export function viewAsOther(on: boolean) {
  document.cookie = `${VIEW}=${on ? "1" : "0"}; path=/; samesite=lax${on ? "" : "; max-age=0"}`;
  window.location.reload();
}

/** Glass sidebar on wide screens; the same links become a bottom dock on phones and tablets. */
function Sidebar({ current }: { current: Section }) {
  const { t } = useI18n();
  const admin = useAdminHint() || current === "admin";
  const viewing = useViewing();
  const sections = admin ? [...SECTIONS, ADMIN_SECTION] : SECTIONS;
  return (
    <div className="sidebar a-side" style={{ "--d": ".05s" } as CSSProperties}>
      <Link href="/home" className="logo a-pop" style={{ "--d": ".26s" } as CSSProperties} aria-label={t("BYD Pulse, home", "BYD Pulse, início")}>
        <AppMark />
      </Link>
      <nav aria-label={t("Sections", "Secções")} style={{ "--icons": sections.length + (viewing ? 1 : 0) } as CSSProperties}>
        {sections.map((s, i) => (
          <Link key={s.id} href={s.href} title={t(s.label)} aria-current={current === s.id ? "page" : undefined} className="a-rise" style={{ "--d": `${0.36 + i * 0.05}s` } as CSSProperties}>
            {current === s.id ? <span className="pip" /> : null}
            {s.icon}
            <span className="label">{t(s.label)}</span>
          </Link>
        ))}
        {viewing ? (
          <button onClick={() => viewAsOther(false)} title={t("Back to administrator", "Voltar a administrador")} aria-label={t("Back to administrator", "Voltar a administrador")} className="a-rise" style={{ "--d": `${0.36 + sections.length * 0.05}s` } as CSSProperties}>
            <span className="grid h-9 w-9 place-items-center rounded-full bg-[#c9b3ff] text-[#1c2733]">
              <IconAdmin size={21} />
            </span>
            <span className="label">{t("Back to admin", "Voltar a admin")}</span>
          </button>
        ) : null}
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
        className="h-10 max-w-32 appearance-none truncate rounded-full bg-white/15 pl-4 pr-8 text-sm font-medium text-ink sm:max-w-56"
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

/** Original app mark: an electric car on a glass tile. No manufacturer logo or lettering. */
export function AppMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={`shrink-0 ${className}`} aria-hidden>
      <rect width="64" height="64" rx="19" fill="#fff" fillOpacity=".2" />
      <path
        fillRule="evenodd"
        d="M14 40v-7.5l4.6-9.2A4 4 0 0 1 22.2 21h19.6a4 4 0 0 1 3.6 2.3L50 32.5V40a3 3 0 0 1-3 3h-1.5v3a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2v-3H24.5v3a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2v-3H17a3 3 0 0 1-3-3ZM20.5 31.5h23L40.4 25H23.6ZM21 34.4a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2ZM43 34.4a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2Z"
        fill="#fff"
      />
    </svg>
  );
}

/** Sign out from any page. */
function LogoutButton() {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const logout = async () => {
    setBusy(true);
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
      title={t("Sign out", "Terminar sessão")}
      aria-label={t("Sign out", "Terminar sessão")}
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

/** Navigation and page header shared by every page. The home page passes the car's name and shows the photo undimmed. */
export function AppHeader({ current, hello, title = "BYD Pulse", children }: { current: Section; hello?: ReactNode; title?: string; children?: ReactNode }) {
  const { t } = useI18n();
  useSessionGuard();
  recordAppOpen(current);
  return (
    <>
      <Title>{current === "live" ? undefined : t([...SECTIONS, ADMIN_SECTION].find((s) => s.id === current)!.label)}</Title>
      {current === "live" ? null : <div className="scene-dim" aria-hidden />}
      <Sidebar current={current} />
      <header className="header">
        <div className="min-w-0">
          <p className="a-rise truncate text-[calc(16*var(--u))] leading-none text-white/93" style={{ "--d": ".14s" } as CSSProperties}>
            {hello ?? t("Car dashboard", "Painel do carro")}
          </p>
          <p className="a-rise mt-[calc(9*var(--u))] truncate text-[calc(19.5*var(--u))] font-bold leading-[1.25] tracking-[calc(-.35*var(--u))]" style={{ "--d": ".22s" } as CSSProperties}>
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
        {t("Developed by Felipe Almeida ·", "Desenvolvido por Felipe Almeida ·")}{" "}
        <a href="https://felipealmeida.xyz/" target="_blank" rel="noopener" className="-my-2 inline-block py-2 text-ink-2 underline underline-offset-2 hover:text-ink">
          felipealmeida.xyz
        </a>
      </p>
    </>
  );
}

export function Footer() {
  const { t } = useI18n();
  return (
    <footer className="page mx-auto w-full max-w-7xl px-4 pb-28 pt-4 text-xs text-ink-3 sm:px-6 desk:max-w-none desk:pb-8">
      <Disclaimer />
      <p className="mt-1">{t("The data comes from BYD's cloud, a few minutes late.", "Os dados vêm da nuvem da BYD, com atraso de alguns minutos.")}</p>
    </footer>
  );
}
