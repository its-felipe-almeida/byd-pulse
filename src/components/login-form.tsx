"use client";

import { Failure, type Said } from "@/lib/i18n/message";
import { useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { noteLogin, track } from "@/lib/analytics/track";
import { REGION_OPTIONS } from "@/lib/settings/schema";
import { MAX_USERS } from "@/lib/users/limits";
import { problem } from "@/lib/i18n";
import { LanguageSwitch, Title, useI18n } from "./language";
import { IconLock } from "./icons";
import { AppMark, Disclaimer } from "./nav";
import { Notice, Segmented } from "./ui";
import { pair } from "@/lib/i18n/lang";
import { CONTACT } from "@/lib/site";

const INPUT =
  "h-11 w-full rounded-xl bg-surface-1 px-3.5 text-[15px] text-ink ring-1 ring-inset ring-line placeholder:text-ink-3 focus:outline-none focus:ring-2 focus:ring-accent disabled:cursor-not-allowed disabled:opacity-60";

/** Where a BYD account is from. The published dashboard is only for Portugal; on a computer, each person chooses. */
type Place = { region: string; country: string; language: string; timeZone: string };
const PORTUGAL: Place = { region: "eu", country: "PT", language: "pt", timeZone: "Europe/Lisbon" };

/** The last one that signed in from this browser, so that signing in again doesn't move the account to another country. */
const PLACE_KEY = "byd-account-place";
function savedPlace(): Place {
  try {
    const saved = JSON.parse(localStorage.getItem(PLACE_KEY) ?? "{}") as Partial<Record<keyof Place, unknown>>;
    const kept = Object.entries(saved).filter(([k, v]) => k in PORTUGAL && typeof v === "string" && v);
    return { ...PORTUGAL, ...Object.fromEntries(kept) };
  } catch {
    return PORTUGAL;
  }
}

const TIME_ZONES = [
  "Europe/Lisbon",
  "Atlantic/Madeira",
  "Atlantic/Azores",
  "Europe/London",
  "Europe/Madrid",
  "Europe/Paris",
  "Europe/Berlin",
  "America/Sao_Paulo",
  "America/Mexico_City",
  "Asia/Singapore",
  "Australia/Sydney",
];

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}

/** Where to go after signing in: only pages of this dashboard. */
function safeNext(next: string | null): string {
  try {
    const url = new URL(next ?? "/home", window.location.origin);
    return url.origin === window.location.origin ? url.pathname + url.search + url.hash : "/home";
  } catch {
    return "/home";
  }
}

const noChange = () => () => {};
/** Opened over plain HTTP from another device: what is typed here can be read on the way. */
const isExposed = () => window.location.protocol === "http:" && !["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);

/** Sign in with the BYD app's account. BYD checks it; the password stays on this computer. */
export function LoginForm() {
  const { say, t } = useI18n();
  const params = useSearchParams();
  const [identifierType, setIdentifierType] = useState<"0" | "1">("0");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [place, setPlace] = useState(PORTUGAL);
  const { region, country, language, timeZone } = place;
  const change = (part: Partial<Place>) => setPlace((p) => ({ ...p, ...part }));
  const [anyCountry, setAnyCountry] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Said | null>(null);
  const [open, setOpen] = useState(true);
  const phone = identifierType === "1";
  const exposed = useSyncExternalStore(noChange, isExposed, () => false);

  // Not knowing is not a problem: the server refuses by itself when there are no places left.
  useEffect(() => {
    fetch("/api/auth/login", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { open?: boolean; anyCountry?: boolean } | null) => {
        setOpen(j?.open !== false);
        if (!j?.anyCountry) return;
        setPlace(savedPlace());
        setAnyCountry(true);
      })
      .catch(() => {});
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    let status = 0; // 0: no answer
    try {
      const r = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, ...place, identifierType }),
      });
      status = r.status;
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: Said };
      if (!r.ok || !j.ok) throw new Failure(j.error ?? pair(`Error ${r.status}`, `Erro ${r.status}`));
      const next = safeNext(params.get("next"));
      // A new login always reads the car when Home opens (dashboard.tsx), whatever was read before.
      try {
        sessionStorage.setItem("byd-read-on-open", "1");
        if (anyCountry) localStorage.setItem(PLACE_KEY, JSON.stringify(place));
      } catch {}
      noteLogin();
      window.location.href = next;
    } catch (err) {
      track("login_failed", { reason: status === 0 ? "network" : status === 429 ? "rate_limited" : status >= 500 ? "unavailable" : "refused" });
      setError(problem(err));
      setBusy(false);
    }
  };

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="scene-dim scene-none" aria-hidden />
      <Title>{t("Sign in", "Entrar")}</Title>
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <LanguageSwitch />
        </div>
        <div className="mb-7 flex flex-col items-center text-center">
          {/* A full load on purpose: this page has no background photo, and the public one picks it while loading. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" aria-label={t("What BYD Pulse is", "O que é o BYD Pulse")}>
            <AppMark className="h-14 w-14" />
          </a>
          <h1 className="mt-5 text-2xl font-semibold tracking-tight">{t("Sign in to BYD Pulse", "Entrar no BYD Pulse")}</h1>
          <p className="mt-1.5 text-sm text-ink-2">{t("Use the same account as in the BYD app.", "Usa a mesma conta da app da BYD.")}</p>
        </div>

        {!open ? (
          <Notice tone="warning">
            <strong className="font-semibold">{t("Registration is closed.", "O registo está fechado.")}</strong>{" "}
            {t(`All ${MAX_USERS} places are taken. If you already have an account, sign in as usual.`, `Os ${MAX_USERS} lugares estão ocupados. Se já tens conta, entra como sempre.`)}
          </Notice>
        ) : anyCountry ? null : (
          <Notice tone="neutral">
            {t("Currently open to users in Portugal. If your country isn't listed,", "Atualmente aberto a utilizadores em Portugal. Se o teu país não está na lista,")}{" "}
            <a href={CONTACT.url} target="_blank" rel="noopener" className="-my-2 inline-block py-2 font-medium underline underline-offset-2">
              {t(CONTACT.link).replace(/^C/, "c")}
            </a>
            .
          </Notice>
        )}

        <form onSubmit={submit} className="glass animate-in space-y-5 rounded-3xl p-5 sm:p-6">
          {error ? <Notice tone="critical">{say(error)}</Notice> : null}

          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">{t("Sign in with", "Entrar com")}</span>
            <Segmented
              label={t("Sign in with", "Entrar com")}
              value={identifierType}
              onChange={setIdentifierType}
              options={[
                { value: "0", label: t("E-mail", "E-mail") },
                { value: "1", label: t("Mobile phone", "Telemóvel"), disabled: true },
              ]}
            />
          </div>

          <Field id="username" label={phone ? t("Mobile phone", "Telemóvel") : t("E-mail", "E-mail")}>
            <input
              id="username"
              type={phone ? "tel" : "email"}
              autoComplete="username"
              required
              autoFocus
              value={username}
              disabled={busy}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={phone ? "912 345 678" : t("name@example.com", "nome@exemplo.com")}
              className={INPUT}
            />
          </Field>

          <Field id="password" label={t("Password", "Palavra-passe")}>
            <div className="relative">
              <input
                id="password"
                type={show ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                disabled={busy}
                onChange={(e) => setPassword(e.target.value)}
                className={`${INPUT} pr-20`}
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                className="absolute inset-y-0 right-2 my-auto h-8 rounded-lg px-2 text-xs font-medium text-ink-2 hover:text-ink"
              >
                {show ? t("Hide", "Esconder") : t("Show", "Mostrar")}
              </button>
            </div>
          </Field>

          <fieldset className="space-y-4 border-t border-line pt-5">
            <legend className="sr-only">{t("Account region", "Região da conta")}</legend>
            <p className="-mt-1 text-xs text-ink-2">
              {anyCountry
                ? t("Where your BYD account was created. An account only exists on the server of its own region.", "Onde a tua conta BYD foi criada. Uma conta só existe no servidor da sua região.")
                : t("BYD account from Portugal. These values are fixed.", "Conta BYD de Portugal. Estes valores estão fixos.")}
            </p>
            <Field id="region" label={t("BYD server region", "Região do servidor BYD")}>
              <select id="region" value={region} disabled={busy || !anyCountry} onChange={(e) => change({ region: e.target.value })} className={INPUT}>
                {REGION_OPTIONS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {t(r.label)}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field id="country" label={t("Country code", "Código do país")}>
                <input
                  id="country"
                  value={country}
                  maxLength={2}
                  required
                  disabled={busy || !anyCountry}
                  onChange={(e) => change({ country: e.target.value.toUpperCase() })}
                  className={`${INPUT} uppercase`}
                />
              </Field>
              <Field id="language" label={t("Account language", "Idioma da conta")}>
                <input
                  id="language"
                  value={language}
                  maxLength={5}
                  required
                  disabled={busy || !anyCountry}
                  onChange={(e) => change({ language: e.target.value })}
                  className={INPUT}
                />
              </Field>
            </div>
            <Field id="timeZone" label={t("Time zone", "Fuso horário")}>
              <input
                id="timeZone"
                list="time-zones"
                value={timeZone}
                required
                disabled={busy || !anyCountry}
                onChange={(e) => change({ timeZone: e.target.value })}
                className={INPUT}
              />
              <datalist id="time-zones">
                {TIME_ZONES.map((z) => (
                  <option key={z} value={z} />
                ))}
              </datalist>
            </Field>
          </fieldset>

          <button
            type="submit"
            disabled={busy}
            className="h-11 w-full rounded-xl bg-accent text-[15px] font-semibold text-accent-ink transition hover:brightness-105 disabled:opacity-70"
          >
            {busy ? t("Checking with BYD…", "A verificar com a BYD…") : t("Sign in", "Entrar")}
          </button>
        </form>

        <p className="mt-5 flex items-center justify-center gap-2 px-1 text-xs text-ink-3">
          <IconLock size={14} className="shrink-0" />
          <span>{exposed ? t("This connection is not encrypted. Use the dashboard's https:// address.", "Esta ligação não está cifrada. Usa o endereço https:// do painel.") : t("Your data is safe.", "Os teus dados estão seguros.")}</span>
        </p>
        <footer className="mt-5 px-1 text-center text-xs text-ink-3">
          <Disclaimer />
        </footer>
      </div>
    </main>
  );
}
