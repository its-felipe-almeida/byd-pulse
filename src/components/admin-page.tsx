"use client";

import { Failure, messageOf, wrap, type Said } from "@/lib/i18n/message";
import { useCallback, useEffect, useState } from "react";
import { browserState, onConsentChange, track } from "@/lib/analytics/track";
import type { FirebaseCheck } from "@/lib/integrations/firebase";
import { problem } from "@/lib/i18n";
import { pair, type Pair } from "@/lib/i18n/lang";
import { IconBolt, IconChart, IconExternal, IconPlug } from "./icons";
import { AppHeader, Footer } from "./nav";
import { PeopleCard, peopleCall, type PeopleState } from "./people-card";
import { AdminMark, Card, Notice, Pill, Row, SkeletonCard, Stat, type Tone } from "./ui";
import { useI18n } from "./language";


/** Database size included in the free plan of Supabase. */
const SUPABASE_LIMIT = 500 * 1024 * 1024;

/** "Administration": who uses the dashboard and how it is running. Never anything about somebody's car. */
export function AdminPage() {
  const { say, t } = useI18n();
  const [state, setState] = useState<PeopleState | null>(null);
  const [error, setError] = useState<Said | null>(null);

  const load = useCallback(() => {
    peopleCall()
      .then(setState)
      .catch((e: Error) => {
        track("load_error", { page: "admin" });
        setError(problem(e));
      });
  }, []);
  useEffect(load, [load]);

  return (
    <>
      <AppHeader current="admin" />
      <main className="page page-top mx-auto w-full max-w-3xl flex-1 px-4 pb-28 pt-6 sm:px-6 sm:pt-8 desk:max-w-[calc(48rem+164*var(--u))]">
        <div className="mb-6">
          <h1 className="flex flex-wrap items-center gap-3 text-2xl font-semibold tracking-tight sm:text-3xl">
            {t("Administration", "Administração")} <AdminMark tag />
          </h1>
          <p className="mt-1.5 text-sm text-ink-2">{t("Who uses the dashboard and how it is running. Only you can see this page.", "Quem usa o painel e como está a correr. Só tu vês esta página.")}</p>
          <p className="mt-1.5 text-sm text-ink-2">
            <AdminMark /> {t("On the other pages, this shield marks what only you see: other people don't get those options or that data.", "Nas outras páginas, este escudo marca o que só tu vês: as outras pessoas não têm essas opções nem recebem esses dados.")}
          </p>
        </div>

        {error ? (
          <Notice tone="critical">
            <span className="font-medium">{t("The administration page couldn't be loaded.", "Não foi possível carregar a administração.")}</span> <span className="text-ink-2">{say(error)}</span>
          </Notice>
        ) : !state ? (
          <div className="space-y-4">
            <SkeletonCard lines={3} />
            <SkeletonCard lines={5} />
          </div>
        ) : (
          <div className="space-y-4">
            <SummaryCard state={state} />
            <PeopleCard state={state} setState={setState} />
            <SystemCard state={state} setState={setState} />
            <IntegrationsCard />
          </div>
        )}
      </main>
      <Footer />
    </>
  );
}

function SummaryCard({ state }: { state: PeopleState }) {
  const { t } = useI18n();
  const { people, max } = state;
  const recording = people.filter((p) => p.status === "recording").length;
  const travelling = people.filter((p) => p.status === "travel").length;
  const free = Math.max(0, max - people.length);
  return (
    <Card title={t("Summary", "Resumo")} icon={<IconChart size={16} />}>
      <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3">
        <Stat label={t("Registered people", "Pessoas registadas")} value={people.length} size="lg" hint={t(`of ${max} at most`, `de ${max} no máximo`)} />
        <Stat label={t("Recording now", "A gravar agora")} value={recording} size="lg" hint={travelling ? t(`${travelling} in Travel Mode`, `${travelling} em Modo Viagem`) : t(`of ${people.length} ${people.length === 1 ? "person" : "people"}`, `de ${people.length} ${people.length === 1 ? "pessoa" : "pessoas"}`)} />
        <Stat label={t("Free places", "Lugares livres")} value={free} size="lg" hint={free ? t("for new accounts", "para novas contas") : t("registration closed", "registo fechado")} />
      </div>
    </Card>
  );
}

/** Actions on the administrator's own account. They answer { ok: false, error } when BYD refuses. */
async function act(action: "test-login" | "restart-collector"): Promise<{ ok?: boolean; error?: Said; vehicles?: number }> {
  const r = await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
  const j = await r.json().catch(() => ({ error: pair(`Error ${r.status}`, `Erro ${r.status}`) }));
  track("admin_action", { action, result: r.ok && j.ok !== false ? "success" : "error" });
  if (!r.ok && !("ok" in j)) throw new Failure(j.error ?? pair(`Error ${r.status}`, `Erro ${r.status}`));
  return j;
}

function SystemCard({ state, setState }: { state: PeopleState; setState: (s: PeopleState) => void }) {
  const { bytes, say, t, timeAgo } = useI18n();
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "good" | "critical"; text: Said } | null>(null);
  const ownError = state.people.find((p) => p.me)?.lastError;
  const run = async (label: string, fn: () => Promise<{ tone: "good" | "critical"; text: Said }>) => {
    setBusy(label);
    setNotice(null);
    try {
      setNotice(await fn());
      setState(await peopleCall());
    } catch (e) {
      setNotice({ tone: "critical", text: problem(e) });
    } finally {
      setBusy(null);
    }
  };
  const btn = "h-9 rounded-lg px-3 text-sm font-medium text-ink-2 ring-1 ring-inset ring-line transition hover:bg-surface-2 hover:text-ink disabled:opacity-60 pointer-coarse:h-11";
  const { people, scheduler } = state;
  const failing = people.filter((p) => p.failing || p.status === "paused").length;
  const measured = people.every((p) => p.bytes !== null);
  return (
    <Card title={t("System", "Sistema")} subtitle={t("The dashboard as a whole, for everyone.", "O painel no seu todo, para todas as pessoas.")} icon={<IconBolt size={16} />}>
      {notice ? <Notice tone={notice.tone}>{say(notice.text)}</Notice> : null}
      <div className="divide-y divide-line text-sm">
        <Row label={t("Where it runs", "Onde corre")}>{state.cloud ? t("In the cloud (Vercel)", "Na nuvem (Vercel)") : t("On a computer", "Num computador")}</Row>
        {scheduler ? (
          <>
            <Row label={t("Reading scheduler", "Agendador das leituras")}>{scheduler.calling ? <Pill tone="good">{t("Calling", "A chamar")}</Pill> : <Pill tone="warning">{t("Not calling", "Sem chamadas")}</Pill>}</Row>
            <Row label={t("Last call from the scheduler", "Última chamada do agendador")}>{scheduler.lastCall ? timeAgo(scheduler.lastCall) : "—"}</Row>
          </>
        ) : null}
        <Row label={t("Recordings with problems", "Recolhas com problemas")}>{failing === 0 ? <Pill tone="good">{t("None", "Nenhuma")}</Pill> : <Pill tone="warning">{failing === 1 ? t("1 person", "1 pessoa") : t(`${failing} people`, `${failing} pessoas`)}</Pill>}</Row>
        {ownError ? (
          <Row label={t("Last error of your recording", "Último erro da tua recolha")}>
            <span className="text-critical">{say(ownError)}</span>
          </Row>
        ) : null}
        <Row label={t("Stored readings and events", "Leituras e eventos guardados")}>{measured ? bytes(people.reduce((sum, p) => sum + (p.bytes ?? 0), 0)) : t("Unavailable", "Indisponível")}</Row>
        {state.supabaseBytes !== undefined ? (
          <Row label={t("Space used in Supabase", "Espaço usado na Supabase")}>{state.supabaseBytes === null ? t("Unavailable", "Indisponível") : t(`${bytes(state.supabaseBytes)} of ${bytes(SUPABASE_LIMIT)}`, `${bytes(state.supabaseBytes)} de ${bytes(SUPABASE_LIMIT)}`)}</Row>
        ) : null}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          className={btn}
          disabled={busy !== null}
          onClick={() =>
            void run("test", async () => {
              const j = await act("test-login");
              if (!j.ok) return { tone: "critical", text: wrap(messageOf(new Failure(j.error ?? "")), (m) => pair(`BYD refused the login: ${m.en}`, `A BYD recusou o login: ${m.pt}`)) };
              return { tone: "good", text: pair(`Signed in to BYD: ${j.vehicles} ${j.vehicles === 1 ? "car" : "cars"} in your account.`, `Login na BYD com sucesso: ${j.vehicles} ${j.vehicles === 1 ? "carro" : "carros"} na tua conta.`) };
            })
          }
        >
          {busy === "test" ? t("Testing…", "A testar…") : t("Test my BYD login", "Testar o meu login na BYD")}
        </button>
        <button
          className={btn}
          disabled={busy !== null}
          onClick={() =>
            void run("restart", async () => {
              await act("restart-collector");
              if (state.people.find((p) => p.me)?.status === "travel") return { tone: "good", text: pair("Travel Mode is on: automatic readings only start again when you turn it off in Settings.", "O Modo Viagem está ligado: as leituras automáticas só recomeçam quando o desligares nas Definições.") };
              return { tone: "good", text: state.cloud ? pair("Your car is read again at the scheduler's next call, within 5 minutes.", "O teu carro volta a ser lido na próxima chamada do agendador, dentro de 5 minutos.") : pair("Your background recording was restarted.", "A tua recolha em segundo plano foi reiniciada.") };
            })
          }
        >
          {busy === "restart" ? t("Restarting…", "A reiniciar…") : t("Restart my recording", "Reiniciar a minha recolha")}
        </button>
      </div>
    </Card>
  );
}

type Browser = Awaited<ReturnType<typeof browserState>>;

/** One status out of the two checks. It is only "A funcionar" when both passed. */
function firebaseStatus(check: FirebaseCheck, browser: Browser | null): { tone: Tone; label: Pair } {
  if (check.state === "off") return { tone: "neutral", label: pair("Not configured", "Não configurado") };
  if (check.state === "error") return { tone: "critical", label: pair("With an error", "Com erro") };
  if (browser === null) return { tone: "neutral", label: pair("Checking…", "A verificar…") };
  if (check.state === "unknown") return { tone: "warning", label: pair("To be confirmed", "Por confirmar") };
  if (browser === "running") return { tone: "good", label: pair("Working", "A funcionar") };
  if (browser === "unsent") return { tone: "warning", label: pair("Events blocked in this browser", "Eventos bloqueados neste browser") };
  return browser === "blocked" ? { tone: "warning", label: pair("Didn't start in this browser", "Não arrancou neste browser") } : { tone: "neutral", label: pair("Configured, not tested", "Configurado, por testar") };
}

const BROWSER: Record<Browser, Pair> = {
  running: pair("Analytics running", "Analytics a correr"),
  unsent: pair("Sending blocked", "Envio bloqueado"),
  blocked: pair("Analytics didn't start", "Analytics não arrancou"),
  off: pair("Off in Settings", "Desligado em Definições"),
};

/** The outside services besides BYD. Each one is asked now, when the page opens or with the button. */
function IntegrationsCard() {
  const { say, t } = useI18n();
  const [check, setCheck] = useState<FirebaseCheck | null>(null);
  const [browser, setBrowser] = useState<Browser | null>(null);
  const [error, setError] = useState<Said | null>(null);
  const [busy, setBusy] = useState(true);

  const verify = useCallback(async () => {
    try {
      const r = await fetch("/api/integrations", { cache: "no-store" });
      const j = (await r.json().catch(() => ({}))) as { firebase?: FirebaseCheck; error?: Said };
      if (!r.ok || !j.firebase) throw new Failure(j.error ?? pair(`Error ${r.status}`, `Erro ${r.status}`));
      setCheck(j.firebase);
      setBrowser(null);
      setError(null);
      setBrowser(await browserState());
      return true;
    } catch (e) {
      setError(problem(e));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    // The answers arrive later; nothing changes on screen before them.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void verify();
    // The question about Analytics can be answered with this page open.
    return onConsentChange(() => void browserState().then(setBrowser));
  }, [verify]);

  const configured = check !== null && check.state !== "off";
  const status = check ? firebaseStatus(check, browser) : null;
  return (
    <Card title={t("Integrations", "Integrações")} subtitle={t("Outside services connected to the dashboard, checked now.", "Serviços externos ligados ao painel, verificados agora.")} icon={<IconPlug size={16} />}>
      {error ? <Notice tone="critical">{t("The integrations couldn't be checked:", "Não foi possível verificar as integrações:")} {say(error)}</Notice> : null}
      <div className="divide-y divide-line text-sm">
        <Row label="Firebase Analytics">{status ? <Pill tone={status.tone}>{t(status.label)}</Pill> : error ? "—" : t("Checking…", "A verificar…")}</Row>
        {configured ? (
          <>
            <Row label={t("Configuration", "Configuração")}>{check.state === "ok" ? t("Accepted by Google", "Aceite pela Google") : check.state === "unknown" ? t("Not checked", "Não verificada") : t("With an error", "Com erro")}</Row>
            {check.state === "error" ? null : <Row label={t("In this browser", "Neste browser")}>{browser ? t(BROWSER[browser]) : t("Checking…", "A verificar…")}</Row>}
          </>
        ) : null}
      </div>
      {check ? (
        <p className="mt-3 text-xs leading-snug text-ink-2">
          {check.state === "off"
            ? t("The four Firebase variables are missing on Vercel. Until then, nothing is sent to Google.", "Faltam as quatro variáveis do Firebase na Vercel. Até lá, nada é enviado à Google.")
            : (check.problem ? say(check.problem) :
              (browser === "running"
                ? t("Google accepts the configuration and Analytics is running here. To confirm that the events arrive, see Realtime in Google Analytics.", "A Google aceita a configuração e o Analytics está a correr aqui. Para confirmar que os eventos chegam, vê Tempo real no Google Analytics.")
                : browser === "blocked"
                  ? t("Google accepts the configuration, but Analytics didn't answer here within 10 seconds. Close every tab of the dashboard and open it again. If it goes on, it may be a blocker in the browser, the network or a fault in the dashboard.", "A Google aceita a configuração, mas o Analytics não respondeu aqui em 10 segundos. Fecha todos os separadores do painel e abre-o de novo. Se continuar, pode ser um bloqueador do browser, a rede ou um erro do painel.")
                  : browser === "unsent"
                    ? t("Analytics started, but this browser doesn't let the events out. Usually it is a blocker, such as Brave's Shields. It may work in other browsers.", "O Analytics arrancou, mas este browser não deixa sair os eventos. O mais comum é um bloqueador, como os Shields do Brave. Noutros browsers pode funcionar.")
                    : browser === "off"
                      ? t("The configuration is right. To test the sending, accept the statistics in Settings → Privacy.", "A configuração está certa. Para testar o envio, aceita as estatísticas em Definições → Privacidade.")
                      : t("Google accepts the configuration. Checking whether Analytics runs in this browser.", "A Google aceita a configuração. A ver se o Analytics corre neste browser.")))}
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          className="h-9 rounded-lg px-3 text-sm font-medium text-ink-2 ring-1 ring-inset ring-line transition hover:bg-surface-2 hover:text-ink disabled:opacity-60 pointer-coarse:h-11"
          disabled={busy || (configured && browser === null)}
          onClick={() => {
            setBusy(true);
            void verify().then((ok) => track("admin_action", { action: "check-integrations", result: ok ? "success" : "error" }));
          }}
        >
          {busy ? t("Checking…", "A verificar…") : t("Check again", "Verificar de novo")}
        </button>
        {configured ? (
          <a className="inline-flex items-center gap-1 px-2 text-sm font-medium text-accent hover:underline pointer-coarse:py-2" href="https://analytics.google.com/" target="_blank" rel="noreferrer">
            {t("Open Google Analytics", "Abrir o Google Analytics")} <IconExternal size={12} />
          </a>
        ) : null}
      </div>
    </Card>
  );
}
