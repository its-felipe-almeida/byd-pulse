"use client";

import { Failure, type Said } from "@/lib/i18n/message";
import { useState } from "react";
import type { EventParams } from "@/lib/analytics/events";
import { track } from "@/lib/analytics/track";
import { problem, type I18n } from "@/lib/i18n";
import { pair, type Pair } from "@/lib/i18n/lang";
import { IconPeople } from "./icons";
import { Card, Notice, Pill, type Tone } from "./ui";
import { useI18n } from "./language";


export interface Person {
  id: string;
  email: string;
  role: "owner" | "member";
  me: boolean;
  createdAt: number;
  status: "recording" | "paused" | "stopped" | "forgotten" | "travel";
  /** The last background reading failed. */
  failing: boolean;
  /** Why, only for the administrator's own readings. */
  lastError?: Said | null;
  lastPoll: number | null;
  pollMinutes: number;
  cars: number;
  /** Size of the readings and events; null when it could not be measured. */
  bytes: number | null;
}

export interface PeopleState {
  max: number;
  people: Person[];
  legacy: { present: boolean; backup: string | null };
  /** Running on Vercel instead of on a computer. */
  cloud: boolean;
  /** The cron job that asks for the readings, only in the cloud. */
  scheduler: { calling: boolean; lastCall: number | null } | null;
  /** Size of the Supabase database, only in the cloud; null when it could not be read. */
  supabaseBytes?: number | null;
  canTransfer: boolean;
}

const STATUS: Record<Person["status"], { tone: Tone; label: Pair }> = {
  recording: { tone: "good", label: pair("Recording", "A gravar") },
  paused: { tone: "warning", label: pair("Login paused", "Login em pausa") },
  travel: { tone: "neutral", label: pair("Travel Mode", "Modo Viagem") },
  stopped: { tone: "neutral", label: pair("Stopped", "Parada") },
  forgotten: { tone: "neutral", label: pair("Must sign in again", "Tem de entrar de novo") },
};

const SMALL = "h-9 shrink-0 rounded-lg px-3 text-xs font-medium ring-1 ring-inset ring-line transition hover:bg-surface-2 disabled:opacity-60 pointer-coarse:h-11";

const DAY = { day: "numeric", month: "short", year: "numeric" } as const;

/** How the dashboard is being used, never what the car did. */
function usage(p: Person, { t, date, timeAgo, bytes }: I18n): string {
  return [
    t(`Since ${date(p.createdAt, DAY)}`, `Desde ${date(p.createdAt, DAY)}`),
    p.cars === 1 ? t("1 car", "1 carro") : t(`${p.cars} cars`, `${p.cars} carros`),
    p.lastPoll ? t(`last checked ${timeAgo(p.lastPoll)}`, `última consulta ${timeAgo(p.lastPoll)}`) : t("never checked", "ainda sem consultas"),
    ...(p.status === "recording" && p.pollMinutes > 0 ? [t(`checked every ${p.pollMinutes} min`, `consulta a cada ${p.pollMinutes} min`)] : []),
    ...(p.bytes === null ? [] : [bytes(p.bytes)]),
  ].join(" · ");
}

export async function peopleCall(body?: object): Promise<PeopleState & { transferred?: boolean }> {
  const r = await fetch("/api/people", body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Failure(j.error ?? pair(`Error ${r.status}`, `Erro ${r.status}`));
  return j;
}

/** Administrator only: who may use this dashboard, and how it is going for each of them. */
export function PeopleCard({ state, setState }: { state: PeopleState; setState: (s: PeopleState) => void }) {
  const loc = useI18n();
  const { say, t } = loc;
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "good" | "critical"; text: Said } | null>(null);

  const run = async (body: { action: EventParams<"admin_action">["action"]; id?: string }, done: Said, confirmText?: string) => {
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
      setNotice({ tone: "critical", text: problem(e) });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const full = state.people.length >= state.max;

  return (
    <Card title={t("People", "Pessoas")} subtitle={t(`Anyone can register with their own BYD account, up to ${state.max} people. Each person sees only their own car.`, `Qualquer pessoa pode registar-se com a própria conta BYD, até ${state.max} pessoas. Cada uma vê apenas o seu carro.`)} icon={<IconPeople size={16} />}>
      {notice ? <Notice tone={notice.tone}>{say(notice.text)}</Notice> : null}
      <ul className="divide-y divide-line">
        {state.people.map((p) => (
          <li key={p.id} className="flex flex-col gap-2 py-3 first:pt-0 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="break-all text-sm font-medium">{p.email}</p>
              <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-ink-2">
                {p.role === "owner" ? t("Dashboard owner", "Dono do painel") : t("Guest", "Convidado")}
                {p.me ? t(" · you", " · tu") : ""}
                <Pill tone={STATUS[p.status].tone}>{t(STATUS[p.status].label)}</Pill>
                {p.failing && p.status === "recording" ? <Pill tone="warning">{t("Last check failed", "Última consulta falhou")}</Pill> : null}
              </p>
              <p className="mt-1.5 text-xs leading-snug text-ink-2">{usage(p, loc)}</p>
            </div>
            {p.role === "owner" || p.me ? null : (
              <div className="flex gap-2">
                {state.canTransfer ? (
                  <button
                    className={`${SMALL} text-ink-2`}
                    disabled={busy}
                    onClick={() => void run({ action: "transfer", id: p.id }, "", t(`Make ${p.email} the owner of the dashboard? You will no longer have access to Administration.`, `Tornar ${p.email} dono do painel? Deixas de ter acesso à Administração.`))}
                  >
                    {t("Make owner", "Tornar dono")}
                  </button>
                ) : null}
                <button
                  className={`${SMALL} text-critical`}
                  disabled={busy}
                  onClick={() =>
                    void run(
                      { action: "remove", id: p.id },
                      pair(`${p.email} was removed and their data was deleted.`, `${p.email} foi removido e os dados foram apagados.`),
                      t(`Remove ${p.email}? This person's history, settings and password are deleted from the dashboard. They can't be recovered. The person can register again while there are free places.`, `Remover ${p.email}? O histórico, as definições e a palavra-passe desta pessoa são apagados do painel. Não é possível recuperar. A pessoa pode voltar a registar-se enquanto houver lugares livres.`),
                    )
                  }
                >
                  {t("Remove", "Remover")}
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>

      <p className="mt-3 border-t border-line pt-4 text-xs leading-snug text-ink-2">
        {full ? t(`All ${state.max} places are taken, so registration is closed. Removing someone opens it again. `, `Os ${state.max} lugares estão ocupados, por isso o registo está fechado. Remover alguém volta a abri-lo. `) : null}
        {t("Each person adds requests to BYD from the same address. Whoever runs the dashboard can, technically, open everyone's data.", "Cada pessoa acrescenta pedidos à BYD a partir do mesmo endereço. Quem gere o painel consegue, tecnicamente, abrir os dados de todos.")}
      </p>

      {state.legacy.present ? (
        <div className="mt-4 border-t border-line pt-4">
          <p className="text-sm font-medium">{t("Files from the previous version", "Ficheiros da versão anterior")}</p>
          <p className="mt-0.5 text-xs leading-snug text-ink-2">
            {t(
              `They were kept so that you could go back, but they include your password in plain text. Once you are sure that all is well, delete them. The history stays in the dashboard${state.legacy.backup ? " and in the backup" : ""}.`,
              `Ficaram guardados para poderes voltar atrás, mas incluem a tua palavra-passe em texto simples. Quando tiveres a certeza de que está tudo bem, apaga-os. O histórico fica no painel${state.legacy.backup ? " e na cópia de segurança" : ""}.`,
            )}
          </p>
          <button
            className={`${SMALL} mt-2.5 text-ink`}
            disabled={busy}
            onClick={() =>
              void run(
                { action: "remove-legacy" },
                pair("Files from the previous version deleted.", "Ficheiros da versão anterior apagados."),
                t("Delete the files from the previous version? After this, the old version of the dashboard no longer has your data.", "Apagar os ficheiros da versão anterior? Depois disto, a versão antiga do painel deixa de ter os teus dados."),
              )
            }
          >
            {t("Delete old files", "Apagar ficheiros antigos")}
          </button>
        </div>
      ) : null}
    </Card>
  );
}
