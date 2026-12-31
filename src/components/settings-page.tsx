"use client";

import { Failure, type Said } from "@/lib/i18n/message";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { cleanNumber, decimalsOf } from "./number-input";
import { settingName } from "@/lib/analytics/events";
import { ANALYTICS, setConsent, track } from "@/lib/analytics/track";
import { useConsent } from "./analytics";
import { REGION_OPTIONS, SECTIONS, SETTINGS, type SettingDef, type SettingView } from "@/lib/settings/schema";
import { problem } from "@/lib/i18n";
import { pair } from "@/lib/i18n/lang";
import { CONTACT } from "@/lib/site";
import { InstallCard } from "./install";
import { LanguageSwitch, useI18n } from "./language";
import { IconAdmin, IconBattery, IconCar, IconChart, IconExternal, IconGlobe, IconHelp, IconLock, IconMoon, IconRefresh } from "./icons";
import { AppHeader, Footer, useAdminHint, useDemo, useViewing, viewAsOther } from "./nav";
import { ThemeSwitch } from "./theme";
import { AdminMark, Card, Notice, Row, SkeletonCard } from "./ui";


interface State {
  role: "owner" | "member";
  settings: SettingView[];
  /** Running on Vercel instead of on a computer. */
  cloud: boolean;
}

const ICON: Record<string, ReactNode> = {
  account: <IconLock size={16} />,
  travel: <IconCar size={16} />,
  updates: <IconRefresh size={16} />,
  battery: <IconBattery size={16} />,
};

const INPUT =
  "h-10 w-full rounded-lg bg-surface-1 px-3 text-sm text-ink ring-1 ring-inset ring-line placeholder:text-ink-3 focus:outline-none focus:ring-2 focus:ring-accent disabled:opacity-60";

const SOURCE_LABEL = { page: pair("Custom", "Personalizado"), env: pair("Default", "Padrão"), default: pair("Default", "Padrão") } as const;

async function saveSettings(body: { changes: Record<string, string | null> }): Promise<State & { error?: Said; changed?: string[] }> {
  const r = await fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: pair(`Error ${r.status}`, `Erro ${r.status}`) }));
  if (!r.ok) throw new Failure(j.error ?? pair(`Error ${r.status}`, `Erro ${r.status}`));
  return j;
}

/** "Settings": every setting the dashboard uses, editable here. Secrets are write-only. */
export function SettingsPage() {
  const { say, t } = useI18n();
  const demo = useDemo();
  const [state, setState] = useState<State | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [error, setError] = useState<Said | null>(null);
  const [notice, setNotice] = useState<{ tone: "good" | "critical" | "neutral"; text: Said } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch("/api/settings", { cache: "no-store" })
      .then((r) => r.json())
      .then((j: State & { error?: Said }) => {
        if (j.error) throw new Failure(j.error);
        setState(j);
      })
      .catch((e: Error) => {
        track("load_error", { page: "settings" });
        setError(problem(e));
      });
  }, []);
  useEffect(load, [load]);

  const view = useMemo(() => new Map(state?.settings.map((s) => [s.key, s]) ?? []), [state]);
  const dirty = Object.keys(draft).filter((k) => {
    const def = SETTINGS.find((d) => d.key === k)!;
    return def.kind === "secret" ? draft[k] !== "" : draft[k] !== view.get(k)?.value;
  });

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      setNotice({ tone: "critical", text: problem(e) });
    } finally {
      setBusy(null);
    }
  };

  const save = (changes: Record<string, string | null>, done: Said) =>
    run("save", async () => {
      const count = (result: "success" | "error") => {
        for (const [key, value] of Object.entries(changes)) {
          const setting = settingName(key);
          if (setting) track("settings_save", { setting, action: value === null ? "default" : "set", result });
        }
      };
      const j = await saveSettings({ changes }).catch((e: Error) => {
        count("error");
        throw e;
      });
      count("success");
      setState(j);
      setDraft({});
      setNotice({ tone: "good", text: j.changed?.length ? done : pair("Nothing changed.", "Nada mudou.") });
    });

  const saveDraft = () => {
    const changes = Object.fromEntries(dirty.map((k) => [k, draft[k]]));
    const relogin = dirty.some((k) => SETTINGS.find((d) => d.key === k)?.relogin);
    void save(changes, relogin ? pair("Saved. The BYD login was made again and worked.", "Guardado. O login na BYD foi feito de novo com sucesso.") : pair("Saved and already applied.", "Guardado e já aplicado."));
  };

  return (
    <>
      <AppHeader current="settings" />
      <main className="page page-top mx-auto w-full max-w-3xl flex-1 px-4 pb-28 pt-6 sm:px-6 sm:pt-8 desk:max-w-[calc(48rem+164*var(--u))]">
        <div className="mb-6">
          <h1 className="page-title">{t("Settings", "Definições")}</h1>
          <p className="mt-1.5 text-sm text-ink-2">{demo
              ? t("In the demonstration you can only change the language and the theme.", "Na demonstração só podes mudar o idioma e o tema.")
              : t("Changes are yours only and apply at once, without restarting the server.", "As alterações são só tuas e aplicam-se logo, sem reiniciar o servidor.")}</p>
        </div>

        {error ? (
          <Notice tone="critical">
            <span className="font-medium">{t("The settings couldn't be loaded.", "Não foi possível carregar as definições.")}</span> <span className="text-ink-2">{say(error)}</span>
          </Notice>
        ) : null}
        {notice ? (
          <div className="mb-4">
            <Notice tone={notice.tone}>{say(notice.text)}</Notice>
          </div>
        ) : null}

        {/* Outside the settings that come from the server: this is the only place to change them once signed in, even if they fail to load. */}
        <div className="mb-4 space-y-4">
          <LanguageCard />
          <ThemeCard />
          <InstallCard />
        </div>
        <ViewCard />

        {!state ? (
          <div className="space-y-4">
            <SkeletonCard lines={5} />
            <SkeletonCard lines={4} />
          </div>
        ) : (
          <div className="space-y-4">
            <AccountCard state={state} />
            {SECTIONS.map((sec) => (
              <Card key={sec.id} title={t(sec.title)} subtitle={t(sec.description)} icon={ICON[sec.id]}>
                <div className="divide-y divide-line">
                  {SETTINGS.filter((d) => d.section === sec.id && view.has(d.key)).map((def) => (
                    <Field
                      key={def.key}
                      def={def}
                      view={view.get(def.key)}
                      value={draft[def.key] ?? (def.kind === "secret" ? "" : (view.get(def.key)?.value ?? ""))}
                      onChange={(v) => setDraft((d) => ({ ...d, [def.key]: v }))}
                      onReset={() => void save({ [def.key]: null }, pair(`"${def.label.en}" is back to its default value.`, `"${def.label.pt}" voltou ao valor padrão.`))}
                      disabled={busy !== null || demo}
                      cloud={state.cloud}
                    />
                  ))}
                </div>
              </Card>
            ))}
            <AnalyticsCard />
          </div>
        )}

        {/* Outside the settings that come from the server: help is needed most when they fail to load. */}
        <div className="mt-4">
          <SupportCard />
        </div>
      </main>

      {dirty.length ? (
        <div className="fixed inset-x-0 bottom-[calc(82px+env(safe-area-inset-bottom))] z-20 px-3 desk:bottom-4">
          <div className="pop animate-in mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-line-strong p-3 sm:px-4">
            <span className="text-sm text-ink-2">
              {dirty.length === 1 ? t("1 unsaved change", "1 alteração por guardar") : t(`${dirty.length} unsaved changes`, `${dirty.length} alterações por guardar`)}
              {dirty.some((k) => SETTINGS.find((d) => d.key === k)?.relogin) ? t(" · will sign in to BYD again", " · vai fazer login na BYD de novo") : ""}
            </span>
            <div className="flex gap-2">
              <button
                onClick={() => setDraft({})}
                disabled={busy !== null}
                className="h-9 rounded-lg px-3 text-sm font-medium text-ink-2 ring-1 ring-inset ring-line transition hover:bg-surface-2 hover:text-ink"
              >
                {t("Discard", "Descartar")}
              </button>
              <button
                onClick={saveDraft}
                disabled={busy !== null}
                className="h-9 rounded-full bg-accent px-4 text-sm font-semibold text-accent-ink transition hover:brightness-105 disabled:opacity-60"
              >
                {busy === "save" ? t("Saving…", "A guardar…") : t("Save changes", "Guardar alterações")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <Footer />
    </>
  );
}

function Field({
  def,
  view,
  value,
  onChange,
  onReset,
  disabled,
  cloud,
}: {
  def: SettingDef;
  view?: SettingView;
  value: string;
  onChange: (v: string) => void;
  onReset: () => void;
  cloud: boolean;
  disabled: boolean;
}) {
  const loc = useI18n();
  const { t } = loc;
  const [show, setShow] = useState(false);
  const id = `s-${def.key}`;
  const source = view?.source ?? "default";
  let control: ReactNode;
  if (def.kind === "toggle") {
    control = <Switch id={id} on={value === "1"} disabled={disabled} onChange={(on) => onChange(on ? "1" : "0")} />;
  } else if (def.kind === "select") {
    control = (
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={`${INPUT} sm:w-64`}>
        {def.options!.map((o) => (
          <option key={o.value} value={o.value}>
            {t(o.label)}
          </option>
        ))}
      </select>
    );
  } else if (def.kind === "secret") {
    control = (
      <div className="flex w-full gap-2 sm:w-64">
        <input
          id={id}
          type={show ? "text" : "password"}
          value={value}
          disabled={disabled}
          autoComplete="new-password"
          placeholder={view?.isSet ? t("•••••••• (set)", "•••••••• (definida)") : t("Not set", "Não definida")}
          onChange={(e) => onChange(e.target.value)}
          className={INPUT}
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          className="h-10 shrink-0 rounded-lg px-2.5 text-xs font-medium text-ink-2 ring-1 ring-inset ring-line hover:text-ink"
          aria-label={show ? t("Hide", "Esconder") : t("Show what you typed", "Mostrar o que escreveste")}
        >
          {show ? t("Hide", "Esconder") : t("Show", "Mostrar")}
        </button>
      </div>
    );
  } else {
    control = (
      <div className="relative w-full sm:w-64">
        <input
          id={id}
          type={def.key === "BYD_USERNAME" ? "email" : "text"}
          inputMode={def.kind === "number" ? (decimalsOf(def.step) > 0 ? "decimal" : "numeric") : undefined}
          value={def.kind === "number" ? cleanNumber(value, decimalsOf(def.step), loc.decimal) : value}
          disabled={disabled}
          placeholder={def.placeholder && t(def.placeholder)}
          autoComplete={def.key === "BYD_USERNAME" ? "username" : "off"}
          onChange={(e) => onChange(def.kind === "number" ? cleanNumber(e.target.value, decimalsOf(def.step), loc.decimal) : e.target.value)}
          className={`${INPUT} ${def.unit ? "pr-14" : ""}`}
        />
        {def.unit ? <span className="pointer-events-none absolute inset-y-0 right-3 grid place-items-center text-xs text-ink-3">{def.unit}</span> : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="text-sm font-medium text-ink">
          {t(def.label)}
        </label>
        {def.admin ? <span className="ml-1.5 inline-flex align-[-2px]"><AdminMark /></span> : null}
        {(() => {
          const cloudHelp = cloud && def.key === "BYD_MQTT" && value === "1" ? t("On: during each reading, the dashboard also gets BYD's notices, such as the car's position.", "Ligado: durante cada leitura, o painel recebe também os avisos da BYD, como a posição do carro.") : undefined;
          const text = (def.kind === "toggle" ? ((value === "1" ? def.helpOn : def.helpOff) ?? def.help) : def.help);
          const help = cloudHelp ?? (text && t(text));
          return help ? <p className="mt-0.5 text-xs leading-snug text-ink-2">{help}</p> : null;
        })()}
        <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-ink-3">
          <span className={`rounded px-1.5 py-0.5 ${source === "page" ? "bg-accent/10 text-accent" : "bg-surface-2"}`}>{t(SOURCE_LABEL[source])}</span>
          {source === "page" ? (
            <button onClick={onReset} disabled={disabled} className="font-medium text-ink-2 hover:text-ink hover:underline">
              {t("Reset to default", "Repor padrão")}
            </button>
          ) : null}
        </p>
      </div>
      <div className={def.kind === "toggle" ? "self-start sm:pt-0.5" : "w-full sm:w-auto"}>{control}</div>
    </div>
  );
}

/** This browser's language. Applies at once, outside "Save changes". */
function LanguageCard() {
  const { t } = useI18n();
  return (
    <Card title={t("Language", "Idioma")} subtitle={t("Of the pages, only for this browser. Applied at once.", "O das páginas, só para este browser. Aplica-se logo.")} icon={<IconGlobe size={16} />}>
      <LanguageSwitch />
    </Card>
  );
}

/** This browser's theme. Applies at once, like the language. */
function ThemeCard() {
  const { t } = useI18n();
  return (
    <Card title={t("Theme", "Tema")} subtitle={t("Only for this browser. System follows your phone or computer.", "Só para este browser. Sistema segue o teu telemóvel ou computador.")} icon={<IconMoon size={16} />}>
      <ThemeSwitch />
    </Card>
  );
}

/** The administrator sees the dashboard as anybody else does: the server answers them the same way. The only thing left of Administration while on. */
function ViewCard() {
  const { t } = useI18n();
  const viewing = useViewing();
  const admin = useAdminHint();
  if (!viewing && !admin) return null;
  return (
    <div className="mb-4">
      <Card
        title={t("See without administrator access", "Ver sem acesso de administrador")}
        subtitle={t("Your car and your data, as someone who isn't the administrator sees them. Only for this browser.", "O teu carro e os teus dados, como os vê quem não é administrador. Só para este browser.")}
        icon={<IconAdmin size={16} />}
        action={<AdminMark tag />}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
          <div className="min-w-0 flex-1">
            <label htmlFor="s-view" className="text-sm font-medium text-ink">
              {t("See as someone who isn't the administrator", "Ver como quem não é administrador")}
            </label>
            <p className="mt-0.5 text-xs leading-snug text-ink-2">
              {viewing
                ? t("On: everything marked with the shield is gone, and the server doesn't send it. What you change here still counts. To go back, turn this off here.", "Ligado: tudo o que tem o escudo desapareceu, e o servidor não o envia. O que alterares continua a contar. Para voltar, desliga aqui.")
                : t("Off: you see everything. When on, you turn it off here. Signing out also turns it off.", "Desligado: vês tudo. Depois de ligado, desliga-se aqui. Sair da conta também o desliga.")}
            </p>
          </div>
          <div className="self-start sm:pt-0.5">
            <Switch id="s-view" on={viewing} onChange={viewAsOther} />
          </div>
        </div>
      </Card>
    </div>
  );
}

/** This browser's choice about Google Analytics. Applies at once, outside "Save changes". */
function AnalyticsCard() {
  const { t } = useI18n();
  const on = useConsent() === "granted";
  if (!ANALYTICS) return null;
  return (
    <Card title={t("Privacy", "Privacidade")} subtitle={t("Only for this browser, and applied at once.", "Vale só para este browser e aplica-se logo.")} icon={<IconChart size={16} />}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="min-w-0 flex-1">
          <label htmlFor="s-analytics" className="text-sm font-medium text-ink">
            {t("Usage statistics", "Estatísticas de utilização")}
          </label>
          <p className="mt-0.5 text-xs leading-snug text-ink-2">
            {on
              ? t("On: Google Analytics, which uses cookies, counts the pages and buttons you use. Your e-mail and the car's data, such as the number plate, the VIN and the location, are never sent.", "Ligado: o Google Analytics, que usa cookies, conta as páginas e os botões que usas. O teu e-mail e os dados do carro, como a matrícula, o VIN e a localização, nunca são enviados.")
              : t("Off: nothing is sent to Google. When on, Google Analytics, which uses cookies, counts the pages and buttons you use, never the car's data.", "Desligado: nada é enviado ao Google. Ligado, o Google Analytics, que usa cookies, conta as páginas e os botões que usas, nunca os dados do carro.")}
          </p>
        </div>
        <div className="self-start sm:pt-0.5">
          <Switch id="s-analytics" on={on} onChange={setConsent} />
        </div>
      </div>
    </Card>
  );
}

/** Where to ask for help: the contact form on the developer's own site. */
function SupportCard() {
  const { t } = useI18n();
  return (
    <Card title={t("Support", "Suporte")} subtitle={t("For questions, problems or suggestions about BYD Pulse.", "Para dúvidas, problemas ou sugestões sobre o BYD Pulse.")} icon={<IconHelp size={16} />}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <p className="min-w-0 flex-1 text-sm text-ink-2">
          {t(CONTACT.about)} {t("Say what happened and on which page, but never send your BYD password.", "Diz o que aconteceu e em que página, mas nunca envies a tua palavra-passe da BYD.")}
        </p>
        <a
          href={CONTACT.url}
          target="_blank"
          rel="noopener"
          data-testid="support"
          className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold text-ink ring-1 ring-inset ring-line-strong transition hover:bg-surface-2 sm:h-10"
        >
          {t(CONTACT.link)}
          <IconExternal size={15} />
        </a>
      </div>
    </Card>
  );
}

function Switch({ id, on, disabled, onChange }: { id: string; on: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      id={id}
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition before:absolute before:-inset-2.5 before:content-[""] ${on ? "bg-accent" : "bg-surface-3 ring-1 ring-inset ring-line"}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full transition-all ${on ? "left-[22px] bg-accent-ink" : "left-0.5 bg-white shadow-sm"}`} />
    </button>
  );
}

function AccountCard({ state }: { state: State }) {
  const { t } = useI18n();
  const user = state.settings.find((s) => s.key === "BYD_USERNAME");
  const val = (k: string) => state.settings.find((s) => s.key === k)?.value ?? "";
  const region = REGION_OPTIONS.find((r) => r.value === val("BYD_REGION"))?.label;
  return (
    <Card title={t("Account", "Conta")} subtitle={t("Only you can see your car, your history and your settings in the dashboard.", "Só tu vês o teu carro, o teu histórico e as tuas definições no painel.")} icon={<IconLock size={16} />}>
      <div className="divide-y divide-line text-sm">
        <Row label={t("Account", "Conta")}>{user?.value ? <span className="break-all font-medium">{user.value}</span> : "—"}</Row>
        <Row label={t("Sign in with", "Entrar com")}>{val("BYD_IDENTIFIER_TYPE") === "1" ? t("Mobile phone", "Telemóvel") : t("E-mail", "E-mail")}</Row>
        <Row label={t("Region", "Região")}>{region ? t(region) : val("BYD_REGION")}</Row>
        <Row label={t("Country and language", "País e idioma")}>
          {val("BYD_COUNTRY_CODE")} · {val("BYD_LANGUAGE")}
        </Row>
        <Row label={t("Time zone", "Fuso horário")}>{val("BYD_TIME_ZONE")}</Row>
        <Row label={t("Access", "Acesso")}>{state.role === "owner" ? t("Dashboard owner", "Dono do painel") : t("Invited by the dashboard's owner", "Convidado pelo dono do painel")}</Row>
      </div>
    </Card>
  );
}
