"use client";

import { useCallback, useEffect, useState } from "react";
import { bytes, timeAgo } from "@/lib/format";
import { IconBolt, IconChart } from "./icons";
import { AppHeader, Footer } from "./nav";
import { PeopleCard, peopleCall, type PeopleState } from "./people-card";
import { Card, Notice, Pill, Row, SkeletonCard, Stat } from "./ui";

/** Database size included in the free plan of Supabase. */
const SUPABASE_LIMIT = 500 * 1024 * 1024;

/** "Administração": who uses the dashboard and how it is running. Never anything about somebody's car. */
export function AdminPage() {
  const [state, setState] = useState<PeopleState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    peopleCall()
      .then(setState)
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  return (
    <>
      <AppHeader current="admin" />
      <main className="page page-top mx-auto w-full max-w-3xl flex-1 px-4 pb-28 pt-6 sm:px-6 sm:pt-8 desk:max-w-[calc(48rem+164*var(--u))]">
        <div className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Administração</h1>
          <p className="mt-1.5 text-sm text-ink-2">Quem usa o painel e como está a correr. Só tu vês esta página.</p>
        </div>

        {error ? (
          <Notice tone="critical">
            <span className="font-medium">Não foi possível carregar a administração.</span> <span className="text-ink-2">{error}</span>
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
          </div>
        )}
      </main>
      <Footer />
    </>
  );
}

function SummaryCard({ state }: { state: PeopleState }) {
  const { people, allowed, max } = state;
  const recording = people.filter((p) => p.status === "recording").length;
  const travelling = people.filter((p) => p.status === "travel").length;
  const free = Math.max(0, max - people.length - allowed.length);
  return (
    <Card title="Resumo" icon={<IconChart size={16} />}>
      <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-4">
        <Stat label="Pessoas registadas" value={people.length} size="lg" hint={`de ${max} no máximo`} />
        <Stat label="Por entrar" value={allowed.length} size="lg" hint={allowed.length === 1 ? "e-mail autorizado" : "e-mails autorizados"} />
        <Stat label="A gravar agora" value={recording} size="lg" hint={travelling ? `${travelling} em Modo Viagem` : `de ${people.length} ${people.length === 1 ? "pessoa" : "pessoas"}`} />
        <Stat label="Lugares livres" value={free} size="lg" hint="para novos convites" />
      </div>
    </Card>
  );
}

/** Actions on the administrator's own account. They answer { ok: false, error } when BYD refuses. */
async function act(action: "test-login" | "restart-collector"): Promise<{ ok?: boolean; error?: string; demo?: boolean; vehicles?: number }> {
  const r = await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
  const j = await r.json().catch(() => ({ error: `Erro ${r.status}` }));
  if (!r.ok && !("ok" in j)) throw new Error(j.error ?? `Erro ${r.status}`);
  return j;
}

function SystemCard({ state, setState }: { state: PeopleState; setState: (s: PeopleState) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "good" | "critical"; text: string } | null>(null);
  const ownError = state.people.find((p) => p.me)?.lastError;
  const run = async (label: string, fn: () => Promise<{ tone: "good" | "critical"; text: string }>) => {
    setBusy(label);
    setNotice(null);
    try {
      setNotice(await fn());
      setState(await peopleCall());
    } catch (e) {
      setNotice({ tone: "critical", text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };
  const btn = "h-9 rounded-lg px-3 text-sm font-medium text-ink-2 ring-1 ring-inset ring-line transition hover:bg-surface-2 hover:text-ink disabled:opacity-60 pointer-coarse:h-11";
  const { people, scheduler } = state;
  const failing = people.filter((p) => p.failing || p.status === "paused").length;
  const measured = people.every((p) => p.bytes !== null);
  return (
    <Card title="Sistema" subtitle="O painel no seu todo, para todas as pessoas." icon={<IconBolt size={16} />}>
      {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
      <div className="divide-y divide-line text-sm">
        <Row label="Onde corre">{state.cloud ? "Na nuvem (Vercel)" : "Num computador"}</Row>
        {scheduler ? (
          <>
            <Row label="Agendador das leituras">{scheduler.calling ? <Pill tone="good">A chamar</Pill> : <Pill tone="warning">Sem chamadas</Pill>}</Row>
            <Row label="Última chamada do agendador">{scheduler.lastCall ? timeAgo(scheduler.lastCall) : "—"}</Row>
          </>
        ) : null}
        <Row label="Recolhas com problemas">{failing === 0 ? <Pill tone="good">Nenhuma</Pill> : <Pill tone="warning">{failing === 1 ? "1 pessoa" : `${failing} pessoas`}</Pill>}</Row>
        {ownError ? (
          <Row label="Último erro da tua recolha">
            <span className="text-critical">{ownError}</span>
          </Row>
        ) : null}
        <Row label="Leituras e eventos guardados">{measured ? bytes(people.reduce((sum, p) => sum + (p.bytes ?? 0), 0)) : "Indisponível"}</Row>
        {state.supabaseBytes !== undefined ? (
          <Row label="Espaço usado na Supabase">{state.supabaseBytes === null ? "Indisponível" : `${bytes(state.supabaseBytes)} de ${bytes(SUPABASE_LIMIT)}`}</Row>
        ) : null}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          className={btn}
          disabled={busy !== null}
          onClick={() =>
            void run("test", async () => {
              const j = await act("test-login");
              if (!j.ok) return { tone: "critical", text: `A BYD recusou o login: ${j.error}` };
              if (j.demo) return { tone: "good", text: "Modo de demonstração: não há login para testar." };
              return { tone: "good", text: `Login na BYD com sucesso: ${j.vehicles} ${j.vehicles === 1 ? "carro" : "carros"} na tua conta.` };
            })
          }
        >
          {busy === "test" ? "A testar…" : "Testar o meu login na BYD"}
        </button>
        <button
          className={btn}
          disabled={busy !== null}
          onClick={() =>
            void run("restart", async () => {
              await act("restart-collector");
              if (state.people.find((p) => p.me)?.status === "travel") return { tone: "good", text: "O Modo Viagem está ligado: as leituras automáticas só recomeçam quando o desligares nas Definições." };
              return { tone: "good", text: state.cloud ? "O teu carro volta a ser lido na próxima chamada do agendador, dentro de 5 minutos." : "A tua recolha em segundo plano foi reiniciada." };
            })
          }
        >
          {busy === "restart" ? "A reiniciar…" : "Reiniciar a minha recolha"}
        </button>
      </div>
    </Card>
  );
}
