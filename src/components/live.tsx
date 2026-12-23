"use client";

import { isSensitive, maskJson, usePrivate } from "./sensitive";
import Link from "next/link";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Json } from "@/lib/byd/types";
import { changeRows } from "@/lib/live/pairs";
import type { FieldChange, LiveEvent } from "@/lib/live/types";
import { DOOR, LOCK, WINDOW, fmt, num, powerGear, seatLevel, sentry, timeAgo } from "@/lib/format";
import { IconBell, IconChevron, IconX } from "./icons";
import { Segmented } from "./ui";

export type LiveStatus = "connecting" | "open" | "snapshot" | "closed";

/** Sent by a page after it read the car, for useLive in the cloud. */
const READ_DONE = "byd-read-done";
export const announceRead = () => window.dispatchEvent(new Event(READ_DONE));

/**
 * Subscribes to the server's live stream for a car (Server-Sent Events).
 * Keeps the event log and calls onLive for every new event. EventSource reconnects by itself.
 * In the cloud the server sends the log once and closes ("snapshot"): the page asks again when it
 * is looked at again and after it read the car, never on a timer.
 */
export function useLive(vin: string | null, onLive?: (ev: LiveEvent) => void) {
  const [events, setEvents] = useState<LiveEvent[]>([]);
  const [status, setStatus] = useState<LiveStatus>("connecting");
  /** Highest event id in the backlog: everything after it arrived while the page was open. */
  const [backlogMax, setBacklogMax] = useState(0);
  const cb = useRef(onLive);
  useEffect(() => {
    cb.current = onLive;
  });
  useEffect(() => {
    if (!vin) return;
    let es: EventSource;
    let seen: number | null = null;
    let once = false;
    const connect = () => {
      es = new EventSource(`/api/live/${encodeURIComponent(vin)}`);
      es.onopen = () => setStatus("open");
      es.onerror = () => setStatus(es.readyState === EventSource.CLOSED ? "closed" : "connecting");
      es.addEventListener("hello", (e) => {
        const { events: backlog, once: snapshot } = JSON.parse((e as MessageEvent).data) as { events: LiveEvent[]; once?: boolean };
        setEvents(backlog);
        const newest = backlog.reduce((x, ev) => Math.max(x, ev.id), 0);
        setBacklogMax((m) => m || newest);
        if (snapshot) {
          once = true;
          es.close();
          setStatus("snapshot");
          const last = seen;
          seen = Math.max(seen ?? 0, newest);
          if (last !== null) for (const ev of backlog) if (ev.id > last) cb.current?.(ev);
          return;
        }
        setStatus("open");
      });
      es.addEventListener("live", (e) => {
        const ev = JSON.parse((e as MessageEvent).data) as LiveEvent;
        setEvents((list) => (list.some((x) => x.id === ev.id) ? list : [...list.slice(-499), ev]));
        cb.current?.(ev);
      });
    };
    connect();
    const again = () => {
      if (once && es.readyState === EventSource.CLOSED && document.visibilityState === "visible") connect();
    };
    document.addEventListener("visibilitychange", again);
    window.addEventListener(READ_DONE, again);
    return () => {
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener(READ_DONE, again);
      es.close();
    };
  }, [vin]);
  return { events, status, backlogMax };
}

// ------------------------------------------------------------ field labels

type Fmt = (v: unknown) => string | null;
const onOff: Fmt = (v) => ({ 1: "Ligado", 2: "Desligado" } as Record<number, string>)[Number(v)] ?? null;
const unit = (u: string, d?: number): Fmt => (v) => (num(v) === null ? null : fmt(num(v), u, d));

const FIELDS: Record<string, [string, Fmt?]> = {
  leftFrontDoorLock: ["Fecho porta frente esq.", LOCK],
  rightFrontDoorLock: ["Fecho porta frente dir.", LOCK],
  leftRearDoorLock: ["Fecho porta trás esq.", LOCK],
  rightRearDoorLock: ["Fecho porta trás dir.", LOCK],
  leftFrontDoor: ["Porta frente esq.", DOOR],
  rightFrontDoor: ["Porta frente dir.", DOOR],
  leftRearDoor: ["Porta trás esq.", DOOR],
  rightRearDoor: ["Porta trás dir.", DOOR],
  backCover: ["Porta-bagagens", DOOR],
  trunkLid: ["Porta-bagagens", DOOR],
  forehold: ["Capô", DOOR],
  leftFrontWindow: ["Vidro frente esq.", WINDOW],
  rightFrontWindow: ["Vidro frente dir.", WINDOW],
  leftRearWindow: ["Vidro trás esq.", WINDOW],
  rightRearWindow: ["Vidro trás dir.", WINDOW],
  skylight: ["Teto de abrir", WINDOW],
  elecPercent: ["Bateria", unit("%", 0)],
  powerBattery: ["Bateria", unit("%", 0)],
  soc: ["Bateria (carga)", unit("%", 0)],
  enduranceMileage: ["Autonomia", unit("km", 0)],
  evEndurance: ["Autonomia elétrica", unit("km", 0)],
  oilEndurance: ["Autonomia combustível", unit("km", 0)],
  totalMileage: ["Conta-quilómetros", unit("km", 0)],
  speed: ["Velocidade", unit("km/h", 0)],
  tempInCar: ["Temperatura interior", unit("°C", 0)],
  mainSettingTempNew: ["Temperatura definida", unit("°C", 0)],
  airRunState: ["Ar condicionado", onOff],
  chargingState: ["Estado de carga", (v) => ({ 1: "A carregar", 0: "Parado", 15: "Parado", 9: "Agendado" } as Record<number, string>)[Number(v)] ?? String(v)],
  chargeState: ["Estado de carga", (v) => ({ 1: "A carregar", 0: "Parado", 15: "Parado", 9: "Agendado" } as Record<number, string>)[Number(v)] ?? String(v)],
  connectState: ["Sinal de ligação (não indica o cabo)", (v) => ({ 1: "1", 0: "0" } as Record<number, string>)[Number(v)] ?? String(v)],
  chargePower: ["Potência de carga", unit("kW")],
  onlineState: ["Ligação do carro", (v) => (Number(v) > 0 ? "Online" : "Em repouso")],
  powerGear: ["Ignição", (v) => powerGear(v)],
  sentryStatus: ["Modo sentinela", (v) => sentry(v)],
  mainSeatHeatState: ["Aquecimento banco condutor", (v) => seatLevel(v)],
  mainSeatVentilationState: ["Ventilação banco condutor", (v) => seatLevel(v)],
  copilotSeatHeatState: ["Aquecimento banco passageiro", (v) => seatLevel(v)],
  copilotSeatVentilationState: ["Ventilação banco passageiro", (v) => seatLevel(v)],
  leftFrontTirepressure: ["Pneu frente esq.", unit("")],
  rightFrontTirepressure: ["Pneu frente dir.", unit("")],
  leftRearTirepressure: ["Pneu trás esq.", unit("")],
  rightRearTirepressure: ["Pneu trás dir.", unit("")],
  tirepressureSystem: ["Sistema de pressão dos pneus", (v) => (Number(v) > 0 ? "Alerta" : "OK")],
  epb: ["Travão de estacionamento", (v) => (Number(v) === 1 ? "Engatado" : "Solto")],
};

function describeChange(c: FieldChange): { label: string; from: string; to: string } {
  const [label, f] = FIELDS[c.key] ?? [c.key];
  const show = (v: unknown) => (f ? f(v) : null) ?? (v === null || v === undefined ? "—" : String(v));
  return { label, from: show(c.from), to: show(c.to) };
}

/** The changes of an event as listed: hours and minutes of the same time in one row. */
export function describeChanges(changes: FieldChange[]) {
  return changeRows(changes).map(({ change, text }) => ({ id: `${change.section}.${change.key}`, key: change.key, ...(text ?? describeChange(change)) }));
}

/** Shown wherever events are listed: BYD only reports state when asked. */
export const STALE_NOTE =
  "Os eventos vêm de consultas periódicas ao carro. Alterações que acontecem entre duas consultas (por exemplo, abrir e fechar uma porta em poucos minutos) podem não aparecer, e o estado mostrado pode estar desatualizado.";

export const EVENT_TITLE: Record<string, string> = {
  auto: "Verificação automática",
  vehicleInfo: "Estado do veículo",
  vehicleStatusPush: "Alteração de estado",
  smartCharge: "Carregamento",
  remoteControl: "Comando remoto ou localização",
  poll: "Consulta periódica ao carro",
  refresh: "Leitura completa",
  history: "Histórico atualizado",
  "mqtt-connected": "Ligação em tempo real",
  "mqtt-error": "Erro na ligação em tempo real",
  "poll-error": "Falha na consulta",
  encrypted: "Mensagem cifrada",
  demo: "Demonstração",
};

/** True when a remoteControl push is only BYD's reply to our location request, not a command. */
function isLocationReply(ev: LiveEvent): boolean {
  if (ev.event !== "remoteControl") return false;
  const raw = ev.raw as { data?: { respondData?: { data?: Record<string, unknown> } } } | undefined;
  const d = raw?.data?.respondData?.data;
  return !!d && ("latitude" in d || "longitude" in d);
}

/** Type label of an event, e.g. "Estado do veículo". */
export function eventTitle(ev: LiveEvent): string {
  if (isLocationReply(ev)) return "Localização recebida";
  if (ev.event === "remoteControl") return "Comando remoto";
  return EVENT_TITLE[ev.event] ?? ev.event;
}

export const SOURCE: Record<LiveEvent["source"], string> = { mqtt: "BYD push", poll: "Consulta automática", refresh: "Leitura pedida", system: "Sistema", demo: "Demo" };

/**
 * Who an event came from. Only the dashboard's own requests (background poll, page open, Atualizar) make the BYD
 * cloud contact the car; BYD pushes are replies to them and system events never leave this computer.
 * A cached answer is never logged as a request (getOverview records only real fetches).
 */
export type Origin = "request" | "byd" | "panel" | "demo";
export const ORIGIN: Record<Origin, { label: string; hint: string; cls: string }> = {
  request: {
    label: "Pedido ao carro",
    hint: "O painel pediu dados à nuvem da BYD, que contacta o carro. Pode acordá-lo e gastar um pouco da bateria de 12 V.",
    cls: "bg-[rgba(246,183,60,0.16)] text-[#f6c25a] ring-1 ring-inset ring-[rgba(246,183,60,0.35)]",
  },
  byd: {
    label: "Da BYD",
    hint: "Enviado pela nuvem da BYD, normalmente em resposta a um pedido do painel. Não é um pedido novo ao carro.",
    cls: "bg-[rgba(90,170,255,0.16)] text-[#8cc4ff] ring-1 ring-inset ring-[rgba(90,170,255,0.35)]",
  },
  panel: {
    label: "Do painel",
    hint: "Registo interno do painel (histórico, definições, ligação). Não contacta a BYD.",
    cls: "bg-surface-2 text-ink-2 ring-1 ring-inset ring-line",
  },
  demo: { label: "Demo", hint: "Evento simulado do modo demonstração.", cls: "bg-surface-2 text-ink-2 ring-1 ring-inset ring-line" },
};

export function originOf(ev: LiveEvent): Origin {
  if (ev.source === "poll" || ev.source === "refresh") return "request";
  if (ev.source === "mqtt") return "byd";
  if (ev.source === "demo") return ev.event === "vehicleInfo" || ev.event === "vehicleStatusPush" ? "byd" : "demo";
  return "panel";
}

export function OriginTag({ ev, origin }: { ev?: LiveEvent; origin?: Origin }) {
  const o = ORIGIN[origin ?? (ev ? originOf(ev) : "panel")];
  return (
    <span title={o.hint} className={`rounded px-1.5 py-px text-[11px] font-semibold ${o.cls}`}>
      {o.label}
    </span>
  );
}

/** A short sentence for the toast and the log, e.g. "Carro trancado". */
export function headline(ev: LiveEvent): string {
  const locks = ev.changes.filter((c) => /DoorLock$/.test(c.key));
  if (locks.length && locks.every((c) => Number(c.to) === 2)) return "Carro trancado";
  if (locks.length && locks.every((c) => Number(c.to) === 1)) return "Carro destrancado";
  if (ev.changes.length) {
    const [d, ...rest] = describeChanges(ev.changes);
    const more = rest.length;
    return `${d.label}: ${d.to}${more > 0 ? ` (+${more})` : ""}`;
  }
  return ev.summary ?? eventTitle(ev);
}

// ------------------------------------------------------------ UI

function clock(t: number) {
  return new Date(t).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function dayLabel(t: number) {
  const d = new Date(t);
  const today = new Date();
  const y = new Date();
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Hoje";
  if (d.toDateString() === y.toDateString()) return "Ontem";
  return d.toLocaleDateString("pt-PT", { weekday: "long", day: "numeric", month: "long" });
}

export function StatusDot({ status }: { status: LiveStatus }) {
  const cls = status === "open" || status === "snapshot" ? "bg-good" : status === "connecting" ? "bg-warning" : "bg-critical";
  return (
    <span className="relative flex h-2 w-2">
      {status === "open" ? <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 ${cls}`} /> : null}
      <span className={`relative inline-flex h-2 w-2 rounded-full ${cls}`} />
    </span>
  );
}

export function liveLabel(status: LiveStatus) {
  return status === "open" ? "Ao vivo" : status === "snapshot" ? "Atualizado ao abrir" : status === "connecting" ? "A ligar…" : "Sem ligação";
}

/** Header button + slide-over panel with every event the server received. */
export function LiveEvents({ events, status, backlogMax = 0 }: { events: LiveEvent[]; status: LiveStatus; backlogMax?: number }) {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(0);
  const last = events.length ? events[events.length - 1].id : 0;
  const unseen = open ? 0 : events.filter((e) => e.id > Math.max(seen, backlogMax)).length;
  const close = useCallback(() => {
    setSeen(last);
    setOpen(false);
  }, [last]);
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="tool"
        aria-label={`Eventos ao vivo (${liveLabel(status)})${unseen ? `, ${unseen} novos` : ""}`}
        title="Eventos ao vivo"
      >
        <IconBell size={21} />
        <span className="absolute bottom-[18%] right-[18%]">
          <StatusDot status={status} />
        </span>
        {unseen ? (
          <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] font-semibold text-accent-ink">
            {unseen > 99 ? "99+" : unseen}
          </span>
        ) : null}
      </button>
      {/* Portal: the blurred header would otherwise trap the fixed panel inside it. */}
      {open ? createPortal(<EventsPanel events={events} status={status} onClose={close} />, document.body) : null}
    </>
  );
}

function EventsPanel({ events, status, onClose }: { events: LiveEvent[]; status: LiveStatus; onClose: () => void }) {
  const [filter, setFilter] = useState<"all" | "changes" | "byd">("all");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  const list = useMemo(() => {
    const f = events.filter((e) => (filter === "changes" ? e.changes.length > 0 : filter === "byd" ? e.source === "mqtt" || e.source === "demo" : true));
    return [...f].reverse().slice(0, 100).map((ev, i, arr) => {
      const day = dayLabel(ev.at);
      return { ev, header: i === 0 || dayLabel(arr[i - 1].at) !== day ? day : null };
    });
  }, [events, filter]);
  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Eventos ao vivo">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />
      <aside className="pop animate-in absolute inset-y-0 right-0 flex w-full max-w-md flex-col border-l border-line shadow-pop">
        <header className="border-b border-line px-5 pb-4 pt-[max(1rem,env(safe-area-inset-top))]">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">Eventos ao vivo</h2>
              <p className="mt-0.5 flex items-center gap-2 text-xs text-ink-2">
                <StatusDot status={status} />
                {liveLabel(status)} · {events.length} {events.length === 1 ? "evento" : "eventos"}
              </p>
            </div>
            <button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-lg text-ink-2 ring-1 ring-inset ring-line hover:bg-surface-2" aria-label="Fechar">
              <IconX size={16} />
            </button>
          </div>
          <p className="mt-3 rounded-lg bg-surface-2 px-3 py-2 text-[11px] leading-snug text-ink-2">{STALE_NOTE}</p>
          <div className="mt-4">
            <Segmented
              label="Filtro"
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: "Todos" },
                { value: "changes", label: "Com alterações" },
                { value: "byd", label: "Só da BYD" },
              ]}
            />
          </div>
        </header>
        <div className="scroll-thin flex-1 overflow-y-auto px-5 pb-4">
          {list.length ? (
            <ol>
              {list.map(({ ev, header }) => {
                return (
                  <li key={ev.id}>
                    {header ? (
                      <div className="sticky top-0 z-10 -mx-5 bg-[#10222c] px-5 pb-2 pt-4 text-xs font-semibold uppercase tracking-wider text-ink-3 first-letter:uppercase">
                        {header}
                      </div>
                    ) : null}
                    <EventItem ev={ev} />
                  </li>
                );
              })}
            </ol>
          ) : (
            <div className="py-16 text-center text-sm text-ink-2">
              Ainda não chegaram eventos.
              <br />
              <span className="text-xs text-ink-3">Tranque ou destranque o carro, ou aguarde pela próxima consulta.</span>
            </div>
          )}
        </div>
        <footer className="border-t border-line px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Link
            href="/events"
            onClick={onClose}
            className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-surface-2 text-sm font-semibold text-accent ring-1 ring-inset ring-line transition hover:bg-surface-3"
          >
            Ver todos os eventos e filtrar →
          </Link>
          <p className="mt-2 text-center text-[11px] text-ink-3">Aqui aparecem os 100 mais recentes.</p>
        </footer>
      </aside>
    </div>
  );
}

export function EventItem({ ev }: { ev: LiveEvent }) {
  const [raw, setRaw] = useState(false);
  const hide = usePrivate();
  const tone = ev.level === "error" ? "text-critical" : ev.level === "warning" ? "text-warning" : "text-ink";
  const dot = ev.level === "error" ? "bg-critical" : ev.level === "warning" ? "bg-warning" : ev.changes.length ? "bg-accent" : "bg-surface-3";
  return (
    <div className="relative border-b border-line py-3 pl-5 last:border-b-0">
      <span className={`absolute left-0 top-[18px] h-2 w-2 rounded-full ${dot}`} />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className={`text-sm font-medium ${tone}`}>{headline(ev)}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-3">
            <span>{eventTitle(ev)}</span>
            <span>·</span>
            <OriginTag ev={ev} />
            {ev.source === "poll" || ev.source === "refresh" ? <span>{SOURCE[ev.source]}</span> : null}
            {EVENT_TITLE[ev.event] && ev.source === "mqtt" ? <span className="font-mono">{ev.event}</span> : null}
          </div>
        </div>
        <span className="tabular shrink-0 text-right text-xs text-ink-2" title={new Date(ev.at).toLocaleString("pt-PT")}>
          {clock(ev.at)}
          <span className="block text-[11px] text-ink-3">{timeAgo(ev.at)}</span>
        </span>
      </div>
      {ev.summary && ev.changes.length ? <p className="mt-1 text-xs text-ink-2">{ev.summary}</p> : null}
      {ev.changes.length ? (
        <ul className="mt-2 space-y-1 rounded-lg bg-surface-2 p-2.5 text-xs">
          {describeChanges(ev.changes).map((d) => {
            return (
              <li key={d.id} className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="text-ink-2">{d.label}</span>
                <span className={`tabular ${isSensitive(d.key) ? "private-text" : ""}`}>
                  <span className="text-ink-3 line-through decoration-ink-3/50">{d.from}</span> <span className="text-ink-3">→</span>{" "}
                  <span className="font-medium">{d.to}</span>
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
      {ev.raw !== undefined ? (
        <div className="mt-2">
          <button onClick={() => setRaw((r) => !r)} className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline pointer-coarse:py-2" aria-expanded={raw}>
            {raw ? "Esconder dados" : "Ver dados recebidos"}
            <IconChevron size={12} className={raw ? "rotate-180" : ""} />
          </button>
          {raw ? (
            <pre className="scroll-thin mt-2 max-h-72 overflow-auto rounded-lg bg-surface-2 p-3 font-mono text-[11px] leading-relaxed text-ink-2 ring-1 ring-inset ring-line">
              {JSON.stringify(hide ? maskJson(ev.raw) : ev.raw, null, 2)}
            </pre>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** A small toast in the corner for changes that arrive while the page is open. */
export function LiveToast({ ev, onDone }: { ev: LiveEvent | null; onDone: () => void }) {
  useEffect(() => {
    if (!ev) return;
    const id = setTimeout(onDone, 5000);
    return () => clearTimeout(id);
  }, [ev, onDone]);
  const shown = ev;
  if (!shown) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-4 desk:bottom-0 desk:justify-end desk:px-6 desk:pb-6">
      <div role="status" className="pop animate-in pointer-events-auto flex max-w-sm items-center gap-3 rounded-2xl border border-line-strong px-4 py-3 text-sm shadow-pop">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent/12 text-accent">
          <IconBell size={16} />
        </span>
        <div className="min-w-0">
          <div className="truncate font-medium">{headline(shown)}</div>
          <div className="text-xs text-ink-2">Atualizado · {clock(shown.at)}</div>
        </div>
      </div>
    </div>
  );
}

/** Merge the fields a live event carries into the page's data. */
export function applyPatch<T extends { realtime: Json | null; charging: Json | null; liveAt?: number }>(data: T, ev: LiveEvent): T {
  if (!ev.patch) return data;
  const clean = (o: Json | undefined) => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v !== null && v !== undefined && v !== ""));
  return {
    ...data,
    liveAt: ev.at,
    realtime: ev.patch.realtime ? { ...(data.realtime ?? {}), ...clean(ev.patch.realtime) } : data.realtime,
    charging: ev.patch.charging ? { ...(data.charging ?? {}), ...clean(ev.patch.charging) } : data.charging,
  };
}

export type { ReactNode };
