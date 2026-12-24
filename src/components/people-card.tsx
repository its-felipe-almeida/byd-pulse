"use client";

import { useState, type FormEvent } from "react";
import type { EventParams } from "@/lib/analytics/events";
import { ANALYTICS, track } from "@/lib/analytics/track";
import { bytes, timeAgo } from "@/lib/format";
import { IconPeople } from "./icons";
import { Card, Notice, Pill, type Tone } from "./ui";

export interface Person {
  id: string;
  email: string;
  /** Who this person is in Google Analytics, which never receives the e-mail. */
  analyticsCode: string;
  role: "owner" | "member";
  me: boolean;
  createdAt: number;
  status: "recording" | "paused" | "stopped" | "forgotten" | "travel";
  /** The last background reading failed. */
  failing: boolean;
  /** Why, only for the administrator's own readings. */
  lastError?: string | null;
  lastPoll: number | null;
  pollMinutes: number;
  cars: number;
  /** Size of the readings and events; null when it could not be measured. */
  bytes: number | null;
}

export interface PeopleState {
  max: number;
  people: Person[];
  allowed: { email: string; addedAt: number }[];
  legacy: { present: boolean; backup: string | null };
  /** Running on Vercel instead of on a computer. */
  cloud: boolean;
  /** The cron job that asks for the readings, only in the cloud. */
  scheduler: { calling: boolean; lastCall: number | null } | null;
  /** Size of the Supabase database, only in the cloud; null when it could not be read. */
  supabaseBytes?: number | null;
  canTransfer: boolean;
}

const STATUS: Record<Person["status"], { tone: Tone; label: string }> = {
  recording: { tone: "good", label: "A gravar" },
  paused: { tone: "warning", label: "Login em pausa" },
  travel: { tone: "neutral", label: "Modo Viagem" },
  stopped: { tone: "neutral", label: "Parada" },
  forgotten: { tone: "neutral", label: "Tem de entrar de novo" },
};

const SMALL = "h-9 shrink-0 rounded-lg px-3 text-xs font-medium ring-1 ring-inset ring-line transition hover:bg-surface-2 disabled:opacity-60 pointer-coarse:h-11";

const DAY = new Intl.DateTimeFormat("pt-PT", { day: "numeric", month: "short", year: "numeric" });

/** How the dashboard is being used, never what the car did. */
function usage(p: Person): string {
  return [
    `Desde ${DAY.format(p.createdAt)}`,
    p.cars === 1 ? "1 carro" : `${p.cars} carros`,
    p.lastPoll ? `última consulta ${timeAgo(p.lastPoll)}` : "ainda sem consultas",
    ...(p.status === "recording" && p.pollMinutes > 0 ? [`consulta a cada ${p.pollMinutes} min`] : []),
    ...(p.bytes === null ? [] : [bytes(p.bytes)]),
  ].join(" · ");
}

export async function peopleCall(body?: object): Promise<PeopleState & { transferred?: boolean }> {
  const r = await fetch("/api/people", body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `Erro ${r.status}`);
  return j;
}

/** Administrator only: who may use this dashboard, and how it is going for each of them. */
export function PeopleCard({ state, setState }: { state: PeopleState; setState: (s: PeopleState) => void }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "good" | "critical"; text: string } | null>(null);

  const run = async (body: { action: EventParams<"admin_action">["action"]; id?: string; email?: string }, done: string, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return false;
    setBusy(true);
    setNotice(null);
    try {
      const j = await peopleCall(body);
      track("admin_action", { action: body.action, result: "success" });
      if (j.transferred) {
        window.location.reload();
        return true;
      }
      setState(j);
      setNotice({ tone: "good", text: done });
      return true;
    } catch (e) {
      track("admin_action", { action: body.action, result: "error" });
      setNotice({ tone: "critical", text: (e as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (await run({ action: "allow", email }, `${email.trim()} já pode entrar com a própria conta BYD.`)) setEmail("");
  };

  const full = state.people.length + state.allowed.length >= state.max;

  return (
    <Card title="Pessoas" subtitle="Só entra quem autorizares aqui, com a própria conta BYD. Cada pessoa vê apenas o seu carro." icon={<IconPeople size={16} />}>
      {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
      <ul className="divide-y divide-line">
        {state.people.map((p) => (
          <li key={p.id} className="flex flex-col gap-2 py-3 first:pt-0 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="break-all text-sm font-medium">{p.email}</p>
              <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-ink-2">
                {p.role === "owner" ? "Dono do painel" : "Convidado"}
                {p.me ? " · tu" : ""}
                <Pill tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Pill>
                {p.failing && p.status === "recording" ? <Pill tone="warning">Última consulta falhou</Pill> : null}
              </p>
              <p className="mt-1.5 text-xs leading-snug text-ink-2">{usage(p)}</p>
              {ANALYTICS ? (
                <p className="mt-1 text-xs leading-snug text-ink-2">
                  Código no Google Analytics: <code className="select-all font-mono text-ink">{p.analyticsCode}</code>
                </p>
              ) : null}
            </div>
            {p.role === "owner" || p.me ? null : (
              <div className="flex gap-2">
                {state.canTransfer ? (
                  <button
                    className={`${SMALL} text-ink-2`}
                    disabled={busy}
                    onClick={() => void run({ action: "transfer", id: p.id }, "", `Tornar ${p.email} dono do painel? Deixas de ter acesso à Administração.`)}
                  >
                    Tornar dono
                  </button>
                ) : null}
                <button
                  className={`${SMALL} text-critical`}
                  disabled={busy}
                  onClick={() =>
                    void run(
                      { action: "remove", id: p.id },
                      `${p.email} foi removido e os dados foram apagados.`,
                      `Remover ${p.email}? O histórico, as definições e a palavra-passe desta pessoa são apagados do painel. Não é possível recuperar.`,
                    )
                  }
                >
                  Remover
                </button>
              </div>
            )}
          </li>
        ))}
        {state.allowed.map((a) => (
          <li key={a.email} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="break-all text-sm font-medium">{a.email}</p>
              <p className="mt-1.5 text-xs text-ink-2">Autorizado, ainda não entrou</p>
            </div>
            <button className={`${SMALL} self-start text-ink-2 sm:self-auto`} disabled={busy} onClick={() => void run({ action: "disallow", email: a.email }, `${a.email} já não pode entrar.`)}>
              Cancelar
            </button>
          </li>
        ))}
      </ul>

      <form onSubmit={add} className="mt-3 border-t border-line pt-4">
        <label htmlFor="person-email" className="text-sm font-medium">
          Autorizar um e-mail
        </label>
        <p className="mt-0.5 text-xs leading-snug text-ink-2">O e-mail da conta BYD dessa pessoa. Ela entra na página de login com a palavra-passe dela.</p>
        <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
          <input
            id="person-email"
            type="email"
            required
            autoComplete="off"
            value={email}
            disabled={busy || full}
            placeholder="nome@exemplo.com"
            onChange={(e) => setEmail(e.target.value)}
            className="h-11 w-full rounded-lg bg-surface-1 px-3 text-sm text-ink ring-1 ring-inset ring-line placeholder:text-ink-3 focus:outline-none focus:ring-2 focus:ring-accent disabled:opacity-60 sm:h-10"
          />
          <button type="submit" disabled={busy || full} className="h-11 shrink-0 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-ink transition hover:brightness-105 disabled:opacity-60 sm:h-10">
            Autorizar
          </button>
        </div>
        <p className="mt-2.5 text-xs leading-snug text-ink-2">
          {full
            ? `Limite de ${state.max} pessoas atingido.`
            : "Cada pessoa acrescenta pedidos à BYD a partir do mesmo endereço. Quem gere o painel consegue, tecnicamente, abrir os dados de todos: avisa quem convidares."}
        </p>
      </form>

      {state.legacy.present ? (
        <div className="mt-4 border-t border-line pt-4">
          <p className="text-sm font-medium">Ficheiros da versão anterior</p>
          <p className="mt-0.5 text-xs leading-snug text-ink-2">
            Ficaram guardados para poderes voltar atrás, mas incluem a tua palavra-passe em texto simples. Quando tiveres a certeza de que está tudo bem, apaga-os. O histórico fica no painel
            {state.legacy.backup ? " e na cópia de segurança" : ""}.
          </p>
          <button
            className={`${SMALL} mt-2.5 text-ink`}
            disabled={busy}
            onClick={() =>
              void run(
                { action: "remove-legacy" },
                "Ficheiros da versão anterior apagados.",
                "Apagar os ficheiros da versão anterior? Depois disto, a versão antiga do painel deixa de ter os teus dados.",
              )
            }
          >
            Apagar ficheiros antigos
          </button>
        </div>
      ) : null}
    </Card>
  );
}
