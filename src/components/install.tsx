"use client";

import Link from "next/link";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { ANALYTICS } from "@/lib/analytics/track";
import { useConsent } from "./analytics";
import { IconCheck, IconDownload, IconMonitor, IconPhone, IconX } from "./icons";
import { INSTALL_CHANGED, type InstallWindow } from "./install-boot";
import { LanguageSwitch, Title, useI18n } from "./language";
import { Disclaimer, useDemo } from "./nav";
import { ThemeButton } from "./theme";
import { ButtonDot, Card } from "./ui";

/** `ready`: the browser itself can install it. The others need the steps of /install. "pending" until the browser can be asked. */
type Install = "pending" | "installed" | "ready" | "ios" | "android" | "computer";

const win = () => window as typeof window & InstallWindow;

function watch(changed: () => void) {
  window.addEventListener(INSTALL_CHANGED, changed);
  return () => window.removeEventListener(INSTALL_CHANGED, changed);
}

function read(): Install {
  const { userAgent, maxTouchPoints } = navigator;
  if (win().bydInstalled || matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone) return "installed";
  if (win().bydInstall) return "ready";
  // An iPad says it is a Mac, but no Mac has a touch screen.
  if (/iPhone|iPad|iPod/.test(userAgent) || (userAgent.includes("Mac") && maxTouchPoints > 1)) return "ios";
  return /Android/i.test(userAgent) ? "android" : "computer";
}

const useInstall = () => useSyncExternalStore<Install>(watch, read, () => "pending");

/** Opens the browser's own question. It can be used only once, whatever the answer. */
async function install() {
  const offer = win().bydInstall;
  if (!offer) return;
  await offer.prompt();
  await offer.userChoice;
  win().bydInstall = undefined;
  window.dispatchEvent(new Event(INSTALL_CHANGED));
}

/** What appears on the home screen, which is not the mark drawn in the pages. */
// eslint-disable-next-line @next/next/no-img-element
const AppIcon = ({ className }: { className: string }) => <img src="/icon-192.png" alt="" width={192} height={192} className={className} />;

/** localStorage key: the notice was closed. */
const CLOSED_KEY = "byd-install-closed";
const never = () => () => {};
const wasClosed = () => {
  try {
    return localStorage.getItem(CLOSED_KEY) === "1";
  } catch {
    return false;
  }
};

/**
 * Notice on Home and on the public page, on phones and tablets, while the app isn't installed. Closed, it doesn't come back on Android. On an iPhone it does the next
 * time the page loads, because nothing there offers to install the app. `low` is for the page without the menu at the bottom.
 */
export function InstallNotice({ low = false }: { low?: boolean }) {
  const { t } = useI18n();
  const state = useInstall();
  const demo = useDemo();
  const answer = useConsent();
  const before = useSyncExternalStore(never, wasClosed, () => true);
  const [closed, setClosed] = useState(false);
  // The question about the statistics uses the same place, and comes first. The public page doesn't ask it.
  const asking = !low && ANALYTICS && (answer === "unknown" || answer === "pending");
  if (closed || demo || asking || !(state === "ios" || (state === "ready" && !before))) return null;

  const close = () => {
    setClosed(true);
    if (state === "ios") return;
    try {
      localStorage.setItem(CLOSED_KEY, "1");
    } catch {}
  };
  const label = t("Install", "Instalar");
  return (
    <div className={`fixed inset-x-0 z-20 px-3 desk:hidden ${low ? "bottom-[calc(12px+env(safe-area-inset-bottom))]" : "bottom-[calc(82px+env(safe-area-inset-bottom))]"}`}>
      <section aria-label={t("Install the app", "Instalar a app")} data-testid="install-notice" className="pop animate-in mx-auto flex max-w-lg items-center gap-3 rounded-2xl border border-line-strong py-2.5 pl-3 pr-1 text-ink shadow-pop">
        <AppIcon className="h-10 w-10 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-tight">{t("Install BYD Pulse", "Instalar o BYD Pulse")}</p>
          <p className="mt-0.5 text-xs leading-snug text-ink-2 max-[379px]:hidden">{state === "ios" ? t("See how, in three steps.", "Vê como, em três passos.") : t("Opens from your home screen, like an app.", "Abre no ecrã principal, como uma app.")}</p>
        </div>
        {state === "ios" ? (
          <Link href="/install" className="btn shrink-0">
            {label}
            <ButtonDot />
          </Link>
        ) : (
          <button
            type="button"
            className="btn shrink-0"
            onClick={() => {
              close();
              void install();
            }}
          >
            {label}
            <ButtonDot />
          </button>
        )}
        <button type="button" onClick={close} aria-label={t("Close", "Fechar")} className="grid h-11 w-9 shrink-0 place-items-center text-ink-3 hover:text-ink">
          <IconX size={16} />
        </button>
      </section>
    </div>
  );
}

/** In Settings. Gone inside the installed app. */
export function InstallCard() {
  const { t } = useI18n();
  const state = useInstall();
  if (state === "installed") return null;
  return (
    <Card title={t("App on your phone", "App no telemóvel")} subtitle={t("BYD Pulse on the home screen, with its own icon and no browser bars.", "O BYD Pulse no ecrã principal, com ícone próprio e sem as barras do browser.")} icon={<IconPhone size={16} />}>
      <Link href="/install" data-testid="install" className="inline-flex h-11 items-center gap-2 rounded-lg px-4 text-sm font-semibold text-ink ring-1 ring-inset ring-line-strong transition hover:bg-surface-2 sm:h-10">
        <IconDownload size={15} />
        {t("Install the app", "Instalar a app")}
      </Link>
    </Card>
  );
}

function Steps({ steps, note }: { steps: ReactNode[]; note: string }) {
  return (
    <>
      <ol className="space-y-4">
        {steps.map((step, i) => (
          <li key={i} className="flex items-start gap-3">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent text-sm font-semibold text-accent-ink">{i + 1}</span>
            <span className="pt-0.5 text-[15px] leading-snug">{step}</span>
          </li>
        ))}
      </ol>
      <p className="mt-5 border-t border-line pt-4 text-xs leading-relaxed text-ink-2">{note}</p>
    </>
  );
}

function Say({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-full bg-surface-2 text-ink-2">{icon}</span>
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="text-sm leading-relaxed text-ink-2">{text}</p>
    </div>
  );
}

/** /install: what to do in this browser. Open to everybody. */
export function InstallPage() {
  const { t } = useI18n();
  const state = useInstall();
  let content: ReactNode = <div className="h-56" />;
  if (state === "installed") {
    content = <Say icon={<IconCheck size={22} />} title={t("Already installed", "Já está instalada")} text={t("Open BYD Pulse from your home screen.", "Abre o BYD Pulse a partir do ecrã principal.")} />;
  } else if (state === "ready") {
    content = (
      <div className="flex flex-col items-center gap-5">
        <Say icon={<IconDownload size={22} />} title={t("One tap is enough", "Basta um toque")} text={t("Your browser installs it. There is nothing to download from a store.", "É o teu browser que a instala. Não há nada para descarregar de uma loja.")} />
        <button type="button" onClick={() => void install()} className="btn btn-lg w-full">
          {t("Install", "Instalar")}
          <ButtonDot />
        </button>
      </div>
    );
  } else if (state === "ios") {
    content = (
      <Steps
        steps={[
          t("In Safari, tap Share (the square with an arrow pointing up). If you don't see it, tap the ··· button first.", "No Safari, toca em Partilhar (o quadrado com uma seta para cima). Se não o vires, toca primeiro no botão ···."),
          t("Scroll down and tap Add to Home Screen.", "Desliza para baixo e toca em Adicionar ao ecrã principal."),
          t("Tap Add. If Open as Web App appears, leave it on.", "Toca em Adicionar. Se aparecer Abrir como aplicação web, deixa ligado."),
        ]}
        note={t("The first time you open it from the home screen, sign in again: the iPhone keeps the app apart from Safari.", "Na primeira vez que a abrires no ecrã principal, entra de novo: o iPhone separa a app do Safari.")}
      />
    );
  } else if (state === "android") {
    content = (
      <Steps
        steps={[
          t("In Chrome, tap the menu (⋮) in the top corner.", "No Chrome, toca no menu (⋮) no canto superior."),
          t("Tap Add to Home screen or Install app.", "Toca em Adicionar ao ecrã principal ou Instalar app."),
          t("Tap Install to confirm.", "Toca em Instalar para confirmar."),
        ]}
        note={t("If BYD Pulse is already installed, open it from the home screen.", "Se o BYD Pulse já está instalado, abre-o a partir do ecrã principal.")}
      />
    );
  } else if (state === "computer") {
    content = <Say icon={<IconMonitor size={22} />} title={t("Open this page on your phone", "Abre esta página no telemóvel")} text={t("On an iPhone use Safari, and on Android use Chrome. The page then shows what to do.", "No iPhone usa o Safari e no Android usa o Chrome. A página mostra então o que fazer.")} />;
  }
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <Title>{t("Install the app", "Instalar a app")}</Title>
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-1.5">
          <LanguageSwitch />
          <ThemeButton />
        </div>
        <div className="mb-7 flex flex-col items-center text-center">
          <AppIcon className="h-14 w-14" />
          <h1 className="mt-6 text-balance text-[clamp(2.25rem,9vw,3rem)] leading-[1.03] tracking-[-0.035em]">{t("Install BYD Pulse", "Instalar o BYD Pulse")}</h1>
          <p className="mt-3 text-base text-ink-2">{t("On your home screen, without an app store.", "No ecrã principal, sem passar por uma loja de apps.")}</p>
        </div>
        <div className="glass animate-in rounded-[28px] p-5 sm:p-7">{content}</div>
        <p className="mt-5 text-center text-sm">
          <Link href="/home" className="inline-block py-2 text-ink-2 underline underline-offset-2 hover:text-ink">
            {t("Go to the dashboard", "Ir para o painel")}
          </Link>
        </p>
        <footer className="mt-3 px-1 text-center text-xs text-ink-3">
          <Disclaimer />
        </footer>
      </div>
    </main>
  );
}
