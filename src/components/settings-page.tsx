"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { cleanNumber, decimalsOf } from "./number-input";
import { REGION_OPTIONS, SECTIONS, SETTINGS, type SettingDef, type SettingView } from "@/lib/settings/schema";
import { timeAgo } from "@/lib/format";
import { IconBattery, IconBolt, IconLock, IconRefresh, IconShield } from "./icons";
import { AppHeader, Footer } from "./nav";
import { PeopleCard } from "./people-card";
import { Card, Notice, Pill, Row, SkeletonCard } from "./ui";

interface State {
  role: "owner" | "member";
  settings: SettingView[];
  demo: boolean;
  /** Running on Vercel instead of on a computer. */
  cloud: boolean;
  collector: { running: boolean; mqtt: string; lastPoll: number | null; lastError: string | null; pollMinutes: number };
  /** Size of the Supabase database. Only the account in BYD_OWNER_EMAIL receives it; null when it could not be read. */
  supabaseBytes?: number | null;
}

const ICON: Record<string, ReactNode> = {
  account: <IconLock size={16} />,
  updates: <IconRefresh size={16} />,
  battery: <IconBattery size={16} />,
  security: <IconShield size={16} />,
};

const INPUT =
  "h-10 w-full rounded-lg bg-surface-1 px-3 text-sm text-ink ring-1 ring-inset ring-line placeholder:text-ink-3 focus:outline-none focus:ring-2 focus:ring-accent disabled:opacity-60";

const SOURCE_LABEL = { page: "Personalizado", env: "Padrão", default: "Padrão" } as const;

/** Database size included in the free plan of Supabase. */
const SUPABASE_LIMIT = 500 * 1024 * 1024;

function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toLocaleString("pt-PT", { maximumFractionDigits: 0 })} KB`;
  return `${(n / 1024 / 1024).toLocaleString("pt-PT", { maximumFractionDigits: 1 })} MB`;
}

async function call(method: "PUT" | "POST", body: unknown): Promise<State & { error?: string; changed?: string[]; ok?: boolean; vehicles?: number }> {
  const r = await fetch("/api/settings", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: `Erro ${r.status}` }));
  if (!r.ok && !("ok" in j)) throw new Error(j.error ?? `Erro ${r.status}`);
  return j;
}

/** "Definições": every setting the dashboard uses, editable here. Secrets are write-only. */
export function SettingsPage() {
  const [state, setState] = useState<State | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "good" | "critical" | "neutral"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch("/api/settings", { cache: "no-store" })
      .then((r) => r.json())
      .then((j: State & { error?: string }) => {
        if (j.error) throw new Error(j.error);
        setState(j);
      })
      .catch((e: Error) => setError(e.message));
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
      setNotice({ tone: "critical", text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const save = (changes: Record<string, string | null>, done: string) =>
    run("save", async () => {
      const j = await call("PUT", { changes });
      setState(j);
      setDraft({});
      setNotice({ tone: "good", text: j.changed?.length ? done : "Nada mudou." });
    });

  const saveDraft = () => {
    const changes = Object.fromEntries(dirty.map((k) => [k, draft[k]]));
    const relogin = dirty.some((k) => SETTINGS.find((d) => d.key === k)?.relogin);
    void save(changes, relogin ? "Guardado. O login na BYD foi feito de novo com sucesso." : "Guardado e já aplicado.");
  };

  return (
    <>
      <AppHeader current="settings" />
      <main className="page page-top mx-auto w-full max-w-3xl flex-1 px-4 pb-28 pt-6 sm:px-6 sm:pt-8 desk:max-w-[calc(48rem+164*var(--u))]">
        <div className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Definições</h1>
          <p className="mt-1.5 text-sm text-ink-2">As alterações são só tuas e aplicam-se logo, sem reiniciar o servidor.</p>
        </div>

        {error ? (
          <Notice tone="critical">
            <span className="font-medium">Não foi possível carregar as definições.</span> <span className="text-ink-2">{error}</span>
          </Notice>
        ) : null}
        {notice ? (
          <div className="mb-4">
            <Notice tone={notice.tone}>{notice.text}</Notice>
          </div>
        ) : null}

        {!state ? (
          <div className="space-y-4">
            <SkeletonCard lines={5} />
            <SkeletonCard lines={4} />
          </div>
        ) : (
          <div className="space-y-4">
            <SessionCard state={state} busy={busy} run={run} />
            {state.role === "owner" ? <PeopleCard /> : null}
            <StatusCard state={state} busy={busy} run={run} setState={setState} setNotice={setNotice} />
            {SECTIONS.map((sec) => (
              <Card key={sec.id} title={sec.title} subtitle={sec.description} icon={ICON[sec.id]}>
                <div className="divide-y divide-line">
                  {SETTINGS.filter((d) => d.section === sec.id).map((def) => (
                    <Field
                      key={def.key}
                      def={def}
                      view={view.get(def.key)}
                      value={draft[def.key] ?? (def.kind === "secret" ? "" : (view.get(def.key)?.value ?? ""))}
                      onChange={(v) => setDraft((d) => ({ ...d, [def.key]: v }))}
                      onReset={() => void save({ [def.key]: null }, `"${def.label}" voltou ao valor padrão.`)}
                      disabled={busy !== null}
                      cloud={state.cloud}
                    />
                  ))}
                </div>
              </Card>
            ))}
          </div>
        )}
      </main>

      {dirty.length ? (
        <div className="fixed inset-x-0 bottom-[calc(82px+env(safe-area-inset-bottom))] z-20 px-3 desk:bottom-4">
          <div className="pop animate-in mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-line-strong p-3 sm:px-4">
            <span className="text-sm text-ink-2">
              {dirty.length === 1 ? "1 alteração por guardar" : `${dirty.length} alterações por guardar`}
              {dirty.some((k) => SETTINGS.find((d) => d.key === k)?.relogin) ? " · vai fazer login na BYD de novo" : ""}
            </span>
            <div className="flex gap-2">
              <button
                onClick={() => setDraft({})}
                disabled={busy !== null}
                className="h-9 rounded-lg px-3 text-sm font-medium text-ink-2 ring-1 ring-inset ring-line transition hover:bg-surface-2 hover:text-ink"
              >
                Descartar
              </button>
              <button
                onClick={saveDraft}
                disabled={busy !== null}
                className="h-9 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-ink transition hover:brightness-105 disabled:opacity-60"
              >
                {busy === "save" ? "A guardar…" : "Guardar alterações"}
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
  const [show, setShow] = useState(false);
  const id = `s-${def.key}`;
  const source = view?.source ?? "default";
  let control: ReactNode;
  if (def.kind === "toggle") {
    const on = value === "1";
    control = (
      <button
        id={id}
        role="switch"
        aria-checked={on}
        disabled={disabled}
        onClick={() => onChange(on ? "0" : "1")}
        className={`relative h-6 w-11 shrink-0 rounded-full transition before:absolute before:-inset-2.5 before:content-[""] ${on ? "bg-accent" : "bg-surface-3 ring-1 ring-inset ring-line"}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full transition-all ${on ? "left-[22px] bg-accent-ink" : "left-0.5 bg-white"}`} />
      </button>
    );
  } else if (def.kind === "select") {
    control = (
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={`${INPUT} sm:w-64`}>
        {def.options!.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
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
          placeholder={view?.isSet ? "•••••••• (definida)" : "Não definida"}
          onChange={(e) => onChange(e.target.value)}
          className={INPUT}
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          className="h-10 shrink-0 rounded-lg px-2.5 text-xs font-medium text-ink-2 ring-1 ring-inset ring-line hover:text-ink"
          aria-label={show ? "Esconder" : "Mostrar o que escreveste"}
        >
          {show ? "Esconder" : "Mostrar"}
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
          value={def.kind === "number" ? cleanNumber(value, decimalsOf(def.step)) : value}
          disabled={disabled}
          placeholder={def.placeholder}
          autoComplete={def.key === "BYD_USERNAME" ? "username" : "off"}
          onChange={(e) => onChange(def.kind === "number" ? cleanNumber(e.target.value, decimalsOf(def.step)) : e.target.value)}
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
          {def.label}
        </label>
        {(() => {
          const cloudHelp = cloud && def.key === "BYD_MQTT" && value === "1" ? "Ligado: durante cada leitura, o painel recebe também os avisos da BYD, como a posição do carro." : undefined;
          const help = cloudHelp ?? (def.kind === "toggle" ? ((value === "1" ? def.helpOn : def.helpOff) ?? def.help) : def.help);
          return help ? <p className="mt-0.5 text-xs leading-snug text-ink-2">{help}</p> : null;
        })()}
        <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-ink-3">
          <span className={`rounded px-1.5 py-0.5 ${source === "page" ? "bg-accent/10 text-accent" : "bg-surface-2"}`}>{SOURCE_LABEL[source]}</span>
          {source === "page" ? (
            <button onClick={onReset} disabled={disabled} className="font-medium text-ink-2 hover:text-ink hover:underline">
              Repor padrão
            </button>
          ) : null}
        </p>
      </div>
      <div className={def.kind === "toggle" ? "self-start sm:pt-0.5" : "w-full sm:w-auto"}>{control}</div>
    </div>
  );
}

function StatusCard({
  state,
  busy,
  run,
  setState,
  setNotice,
}: {
  state: State;
  busy: string | null;
  run: (label: string, fn: () => Promise<void>) => Promise<void>;
  setState: (s: State) => void;
  setNotice: (n: { tone: "good" | "critical" | "neutral"; text: string }) => void;
}) {
  const c = state.collector;
  const mqtt =
    c.mqtt === "connected" ? <Pill tone="good">{state.cloud ? "Ligado durante as leituras" : "Ligado"}</Pill> : c.mqtt === "connecting" ? <Pill tone="accent">A ligar…</Pill> : c.mqtt === "error" ? <Pill tone="critical">Com erro</Pill> : <Pill tone="neutral">Desligado</Pill>;
  const btn = "h-9 rounded-lg px-3 text-sm font-medium text-ink-2 ring-1 ring-inset ring-line transition hover:bg-surface-2 hover:text-ink disabled:opacity-60";
  return (
    <Card title="Estado do servidor" subtitle={state.cloud ? "O painel corre na nuvem e lê o carro quando o agendador o chama." : "O que está a correr agora neste computador."} icon={<IconBolt size={16} />}>
      {state.demo ? (
        <div className="mb-3">
          <Notice tone="warning">Modo de demonstração: os dados são fictícios. Desliga-o em «Modo», mais abaixo, para ver o teu carro.</Notice>
        </div>
      ) : null}
      <div className="divide-y divide-line text-sm">
        <Row label="Recolha em segundo plano">{c.running ? <Pill tone="good">A correr</Pill> : <Pill tone="neutral">Parada</Pill>}</Row>
        <Row label="Notificações da BYD (MQTT)">{mqtt}</Row>
        <Row label="Última consulta ao carro">{c.lastPoll ? timeAgo(c.lastPoll) : "—"}</Row>
        {state.supabaseBytes !== undefined ? (
          <Row label="Espaço usado na Supabase">{state.supabaseBytes === null ? "Indisponível" : `${bytes(state.supabaseBytes)} de ${bytes(SUPABASE_LIMIT)}`}</Row>
        ) : null}
        {c.lastError ? <Row label="Último erro"><span className="text-critical">{c.lastError}</span></Row> : null}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          className={btn}
          disabled={busy !== null}
          onClick={() =>
            void run("test", async () => {
              const j = await call("POST", { action: "test-login" });
              if (j.ok) setNotice({ tone: "good", text: j.vehicles !== undefined && !("demo" in j && j.demo) ? `Login na BYD com sucesso: ${j.vehicles} ${j.vehicles === 1 ? "carro" : "carros"} na conta.` : "Modo de demonstração: não há login para testar." });
              else setNotice({ tone: "critical", text: `A BYD recusou o login: ${j.error}` });
            })
          }
        >
          {busy === "test" ? "A testar…" : "Testar login na BYD"}
        </button>
        <button
          className={btn}
          disabled={busy !== null}
          onClick={() =>
            void run("cache", async () => {
              setState(await call("POST", { action: "clear-cache" }));
              setNotice({ tone: "good", text: "Cache limpa. A próxima leitura pergunta ao carro." });
            })
          }
        >
          {busy === "cache" ? "A limpar…" : "Limpar cache"}
        </button>
        <button
          className={btn}
          disabled={busy !== null}
          onClick={() =>
            void run("restart", async () => {
              setState(await call("POST", { action: "restart-collector" }));
              setNotice({ tone: "good", text: state.cloud ? "O carro volta a ser lido na próxima chamada do agendador, dentro de 5 minutos." : "Recolha em segundo plano reiniciada." });
            })
          }
        >
          {busy === "restart" ? "A reiniciar…" : "Reiniciar recolha"}
        </button>
      </div>
    </Card>
  );
}

function SessionCard({ state, busy, run }: { state: State; busy: string | null; run: (label: string, fn: () => Promise<void>) => Promise<void> }) {
  const user = state.settings.find((s) => s.key === "BYD_USERNAME");
  const val = (k: string) => state.settings.find((s) => s.key === k)?.value ?? "";
  const regionLabel = REGION_OPTIONS.find((r) => r.value === val("BYD_REGION"))?.label ?? val("BYD_REGION");
  const logout = (label: string, body: object, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    void run(label, async () => {
      const r = await fetch("/api/auth/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error(`Erro ${r.status}`);
      // Full reload: drop the live stream and every cached state.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/login");
    });
  };
  const btn = "h-9 rounded-lg px-3 text-sm font-medium ring-1 ring-inset ring-line transition hover:bg-surface-2 disabled:opacity-60";
  return (
    <Card title="Conta e sessão" subtitle="Só tu vês o teu carro, o teu histórico e as tuas definições no painel." icon={<IconLock size={16} />}>
      <div className="divide-y divide-line text-sm">
        <Row label="Conta">{user?.value ? <span className="break-all font-medium">{user.value}</span> : "—"}</Row>
        <Row label="Entrar com">{val("BYD_IDENTIFIER_TYPE") === "1" ? "Telemóvel" : "E-mail"}</Row>
        <Row label="Região">{regionLabel}</Row>
        <Row label="País e idioma">
          {val("BYD_COUNTRY_CODE")} · {val("BYD_LANGUAGE")}
        </Row>
        <Row label="Fuso horário">{val("BYD_TIME_ZONE")}</Row>
        <Row label="Acesso">{state.role === "owner" ? "Dono do painel" : "Convidado pelo dono do painel"}</Row>
        <Row label="Palavra-passe da BYD">{state.cloud ? "Cifrada, na base de dados do painel" : "Cifrada, só no computador do painel"}</Row>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button className={`${btn} text-ink`} disabled={busy !== null} onClick={() => logout("logout", {})}>
          Terminar sessão
        </button>
        <button
          className={`${btn} text-ink-2`}
          disabled={busy !== null}
          onClick={() => logout("everywhere", { everywhere: true }, "Terminar a sessão em todos os browsers e telemóveis?")}
        >
          Terminar em todos os dispositivos
        </button>
        <button
          className={`${btn} text-critical`}
          disabled={busy !== null}
          onClick={() =>
            logout(
              "forget",
              { forget: true },
              "Apagar o e-mail e a palavra-passe da BYD guardados no painel? A recolha em segundo plano pára até entrares de novo.",
            )
          }
        >
          {state.cloud ? "Esquecer conta neste painel" : "Esquecer conta neste computador"}
        </button>
      </div>
    </Card>
  );
}
