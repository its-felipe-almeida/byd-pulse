"use client";

import { isSensitive, maskJson, usePrivate } from "./sensitive";
import Link from "next/link";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { track } from "@/lib/analytics/track";
import type { Json } from "@/lib/byd/types";
import { isLocationReply } from "@/lib/live/location";
import { changeRows } from "@/lib/live/pairs";
import type { FieldChange, LiveEvent } from "@/lib/live/types";
import { num } from "@/lib/format";
import type { I18n } from "@/lib/i18n";
import { pair, type Pair } from "@/lib/i18n/lang";
import { IconBell, IconChevron, IconX } from "./icons";
import { AdminMark, Segmented } from "./ui";
import { useI18n } from "./language";
import { useAdminHint } from "./nav";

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

/** The value of a field in words, or null to show it as it came. */
type Fmt = (v: unknown, i: I18n) => string | null;
const DOOR: Fmt = (v, i) => i.door(v);
const LOCK: Fmt = (v, i) => i.lock(v);
const WINDOW: Fmt = (v, i) => i.window(v);
const SEAT: Fmt = (v, i) => i.seatLevel(v);
const CHARGE: Fmt = (v, { t }) => ({ 1: t("Charging", "A carregar"), 0: t("Stopped", "Parado"), 15: t("Stopped", "Parado"), 9: t("Scheduled", "Agendado") } as Record<number, string>)[Number(v)] ?? String(v);
const onOff: Fmt = (v, { t }) => ({ 1: t("On", "Ligado"), 2: t("Off", "Desligado") } as Record<number, string>)[Number(v)] ?? null;
const unit = (u: string, d?: number): Fmt => (v, i) => (num(v) === null ? null : i.fmt(num(v), u, d));

const FIELDS: Record<string, [Pair, Fmt?]> = {
  leftFrontDoorLock: [pair("Front left door lock", "Fecho porta frente esq."), LOCK],
  rightFrontDoorLock: [pair("Front right door lock", "Fecho porta frente dir."), LOCK],
  leftRearDoorLock: [pair("Rear left door lock", "Fecho porta trás esq."), LOCK],
  rightRearDoorLock: [pair("Rear right door lock", "Fecho porta trás dir."), LOCK],
  leftFrontDoor: [pair("Front left door", "Porta frente esq."), DOOR],
  rightFrontDoor: [pair("Front right door", "Porta frente dir."), DOOR],
  leftRearDoor: [pair("Rear left door", "Porta trás esq."), DOOR],
  rightRearDoor: [pair("Rear right door", "Porta trás dir."), DOOR],
  backCover: [pair("Boot", "Porta-bagagens"), DOOR],
  trunkLid: [pair("Boot", "Porta-bagagens"), DOOR],
  forehold: [pair("Bonnet", "Capô"), DOOR],
  leftFrontWindow: [pair("Front left window", "Vidro frente esq."), WINDOW],
  rightFrontWindow: [pair("Front right window", "Vidro frente dir."), WINDOW],
  leftRearWindow: [pair("Rear left window", "Vidro trás esq."), WINDOW],
  rightRearWindow: [pair("Rear right window", "Vidro trás dir."), WINDOW],
  skylight: [pair("Sunroof", "Teto de abrir"), WINDOW],
  elecPercent: [pair("Battery", "Bateria"), unit("%", 0)],
  powerBattery: [pair("Battery", "Bateria"), unit("%", 0)],
  soc: [pair("Battery (charging)", "Bateria (carga)"), unit("%", 0)],
  enduranceMileage: [pair("Range", "Autonomia"), unit("km", 0)],
  evEndurance: [pair("Electric range", "Autonomia elétrica"), unit("km", 0)],
  oilEndurance: [pair("Fuel range", "Autonomia combustível"), unit("km", 0)],
  totalMileage: [pair("Odometer", "Conta-quilómetros"), unit("km", 0)],
  speed: [pair("Speed", "Velocidade"), unit("km/h", 0)],
  tempInCar: [pair("Cabin temperature", "Temperatura interior"), unit("°C", 0)],
  mainSettingTempNew: [pair("Set temperature", "Temperatura definida"), unit("°C", 0)],
  airRunState: [pair("Air conditioning", "Ar condicionado"), onOff],
  chargingState: [pair("Charging state", "Estado de carga"), CHARGE],
  chargeState: [pair("Charging state", "Estado de carga"), CHARGE],
  connectState: [pair("Connection signal (doesn't tell about the cable)", "Sinal de ligação (não indica o cabo)"), (v) => ({ 1: "1", 0: "0" } as Record<number, string>)[Number(v)] ?? String(v)],
  chargePower: [pair("Charging power", "Potência de carga"), unit("kW")],
  onlineState: [pair("Car's connection", "Ligação do carro"), (v, { t }) => (Number(v) > 0 ? t("Online", "Online") : t("Asleep", "Em repouso"))],
  powerGear: [pair("Ignition", "Ignição"), (v, i) => i.powerGear(v)],
  sentryStatus: [pair("Sentry mode", "Modo sentinela"), (v, i) => i.sentry(v)],
  mainSeatHeatState: [pair("Driver's seat heating", "Aquecimento banco condutor"), SEAT],
  mainSeatVentilationState: [pair("Driver's seat ventilation", "Ventilação banco condutor"), SEAT],
  copilotSeatHeatState: [pair("Passenger's seat heating", "Aquecimento banco passageiro"), SEAT],
  copilotSeatVentilationState: [pair("Passenger's seat ventilation", "Ventilação banco passageiro"), SEAT],
  leftFrontTirepressure: [pair("Front left tyre", "Pneu frente esq."), unit("")],
  rightFrontTirepressure: [pair("Front right tyre", "Pneu frente dir."), unit("")],
  leftRearTirepressure: [pair("Rear left tyre", "Pneu trás esq."), unit("")],
  rightRearTirepressure: [pair("Rear right tyre", "Pneu trás dir."), unit("")],
  tirepressureSystem: [pair("Tyre pressure system", "Sistema de pressão dos pneus"), (v, { t }) => (Number(v) > 0 ? t("Alert", "Alerta") : "OK")],
  epb: [pair("Parking brake", "Travão de estacionamento"), (v, { t }) => (Number(v) === 1 ? t("Engaged", "Engatado") : t("Released", "Solto"))],
};

function describeChange(c: FieldChange, i: I18n): { label: string; from: string; to: string } {
  const [label, f] = FIELDS[c.key] ?? [];
  const show = (v: unknown) => (f ? f(v, i) : null) ?? (v === null || v === undefined ? "—" : String(v));
  return { label: label ? i.t(label) : c.key, from: show(c.from), to: show(c.to) };
}

/** The changes of an event as listed: hours and minutes of the same time in one row. */
export function describeChanges(changes: FieldChange[], i: I18n) {
  return changeRows(changes).map(({ change, text }) => ({ id: `${change.section}.${change.key}`, key: change.key, code: !text && !FIELDS[change.key], ...(text ? { ...text, label: i.t(text.label) } : describeChange(change, i)) }));
}

/** Shown wherever events are listed: BYD only reports state when asked. */
export const STALE_NOTE =
  pair("Events come from periodic checks of the car. Changes that happen between two checks (for example, opening and closing a door within a few minutes) may not appear, and the state shown may be out of date.", "Os eventos vêm de consultas periódicas ao carro. Alterações que acontecem entre duas consultas (por exemplo, abrir e fechar uma porta em poucos minutos) podem não aparecer, e o estado mostrado pode estar desatualizado.");

export const EVENT_TITLE: Record<string, Pair> = {
  auto: pair("Automatic check", "Verificação automática"),
  vehicleInfo: pair("Vehicle state", "Estado do veículo"),
  vehicleStatusPush: pair("State change", "Alteração de estado"),
  smartCharge: pair("Charging", "Carregamento"),
  remoteControl: pair("Remote command or location", "Comando remoto ou localização"),
  poll: pair("Periodic check of the car", "Consulta periódica ao carro"),
  refresh: pair("Full reading", "Leitura completa"),
  history: pair("History updated", "Histórico atualizado"),
  "mqtt-connected": pair("Real-time connection", "Ligação em tempo real"),
  "mqtt-error": pair("Real-time connection error", "Erro na ligação em tempo real"),
  "poll-error": pair("Check failed", "Falha na consulta"),
  encrypted: pair("Encrypted message", "Mensagem cifrada"),
  settings: pair("Settings", "Definições"),
};

/** Events only the administrator receives (byd/visible.ts), besides BYD pushes with an unknown name. */
const DIAGNOSTIC = new Set(["mqtt-connected", "mqtt-error", "encrypted"]);

/** Type label of an event, e.g. "Vehicle state". */
export function eventTitle(ev: LiveEvent, { t }: I18n): string {
  if (isLocationReply(ev)) return t("Location received", "Localização recebida");
  if (ev.event === "remoteControl") return t("Remote command", "Comando remoto");
  return EVENT_TITLE[ev.event] ? t(EVENT_TITLE[ev.event]) : ev.event;
}

export const SOURCE: Record<LiveEvent["source"], Pair> = { mqtt: pair("BYD push", "BYD push"), poll: pair("Automatic check", "Consulta automática"), refresh: pair("Requested reading", "Leitura pedida"), system: pair("System", "Sistema") };

/**
 * Who an event came from. Only the dashboard's own requests (background poll, page open, Refresh) make the BYD
 * cloud contact the car; BYD pushes are replies to them and system events never leave this computer.
 * A cached answer is never logged as a request (getOverview records only real fetches).
 */
export type Origin = "request" | "byd" | "panel";
export const ORIGIN: Record<Origin, { label: Pair; hint: Pair; cls: string }> = {
  request: {
    label: pair("Request to the car", "Pedido ao carro"),
    hint: pair("The dashboard asked BYD's cloud for data, and the cloud contacts the car. It may wake it up and use a little of the 12 V battery.", "O painel pediu dados à nuvem da BYD, que contacta o carro. Pode acordá-lo e gastar um pouco da bateria de 12 V."),
    cls: "bg-warning/10 text-warning ring-1 ring-inset ring-warning/25",
  },
  byd: {
    label: pair("From BYD", "Da BYD"),
    hint: pair("Sent by BYD's cloud, usually in reply to a request from the dashboard. It isn't a new request to the car.", "Enviado pela nuvem da BYD, normalmente em resposta a um pedido do painel. Não é um pedido novo ao carro."),
    cls: "bg-info/10 text-info ring-1 ring-inset ring-info/25",
  },
  panel: {
    label: pair("From the dashboard", "Do painel"),
    hint: pair("The dashboard's own log (history, settings, connection). Doesn't contact BYD.", "Registo interno do painel (histórico, definições, ligação). Não contacta a BYD."),
    cls: "bg-surface-2 text-ink-2 ring-1 ring-inset ring-line",
  },
};

export function originOf(ev: LiveEvent): Origin {
  if (ev.source === "poll" || ev.source === "refresh") return "request";
  if (ev.source === "mqtt") return "byd";
  return "panel";
}

export function OriginTag({ ev, origin }: { ev?: LiveEvent; origin?: Origin }) {
  const { t } = useI18n();
  const o = ORIGIN[origin ?? (ev ? originOf(ev) : "panel")];
  return (
    <span title={t(o.hint)} className={`rounded px-1.5 py-px text-[11px] font-semibold ${o.cls}`}>
      {t(o.label)}
    </span>
  );
}

/** A short sentence for the toast and the log, e.g. "Carro trancado". */
export function headline(ev: LiveEvent, i: I18n): string {
  const { t, say } = i;
  const locks = ev.changes.filter((c) => /DoorLock$/.test(c.key));
  if (locks.length && locks.every((c) => Number(c.to) === 2)) return t("Car locked", "Carro trancado");
  if (locks.length && locks.every((c) => Number(c.to) === 1)) return t("Car unlocked", "Carro destrancado");
  if (ev.changes.length) {
    const [d, ...rest] = describeChanges(ev.changes, i);
    const more = rest.length;
    return `${d.label}: ${d.to}${more > 0 ? ` (+${more})` : ""}`;
  }
  return ev.summary ? say(ev.summary) : eventTitle(ev, i);
}

// ------------------------------------------------------------ UI

export function dayLabel(at: number, { t, date }: I18n) {
  const d = new Date(at);
  const today = new Date();
  const y = new Date();
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return t("Today", "Hoje");
  if (d.toDateString() === y.toDateString()) return t("Yesterday", "Ontem");
  return date(at, { weekday: "long", day: "numeric", month: "long" });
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

export function liveLabel(status: LiveStatus, { t }: I18n) {
  return status === "open" ? t("Live", "Ao vivo") : status === "snapshot" ? t("Updated on opening", "Atualizado ao abrir") : status === "connecting" ? t("Connecting…", "A conectar…") : t("No connection", "Sem ligação");
}

/** Header button + slide-over panel with every event the server received. Only the administrator sees it, like the Events page. */
export function LiveEvents({ events, status, backlogMax = 0 }: { events: LiveEvent[]; status: LiveStatus; backlogMax?: number }) {
  const loc = useI18n();
  const { t } = loc;
  const admin = useAdminHint();
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(0);
  const last = events.length ? events[events.length - 1].id : 0;
  const unseen = open ? 0 : events.filter((e) => e.id > Math.max(seen, backlogMax)).length;
  const close = useCallback(() => {
    setSeen(last);
    setOpen(false);
  }, [last]);
  if (!admin) return null;
  return (
    <>
      <button
        onClick={() => {
          track("live_events_open");
          setOpen(true);
        }}
        className="tool"
        aria-label={`${t("Live events", "Eventos ao vivo")} (${liveLabel(status, loc)})${unseen ? t(`, ${unseen} new`, `, ${unseen} novos`) : ""}`}
        title={t("Live events", "Eventos ao vivo")}
      >
        <IconBell size={21} />
        <span className="absolute bottom-[18%] right-[18%]">
          <StatusDot status={status} />
        </span>
        {unseen ? (
          <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] font-semibold text-accent-ink">
            {unseen > 99 ? "99+" : unseen}
          </span>
        ) : (
          <AdminMark corner />
        )}
      </button>
      {/* Portal: the blurred header would otherwise trap the fixed panel inside it. */}
      {open ? createPortal(<EventsPanel events={events} status={status} onClose={close} />, document.body) : null}
    </>
  );
}

function EventsPanel({ events, status, onClose }: { events: LiveEvent[]; status: LiveStatus; onClose: () => void }) {
  const loc = useI18n();
  const { t } = loc;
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
    const f = events.filter((e) => (filter === "changes" ? e.changes.length > 0 : filter === "byd" ? e.source === "mqtt" : true));
    return [...f].reverse().slice(0, 100).map((ev, i, arr) => {
      const day = dayLabel(ev.at, loc);
      return { ev, header: i === 0 || dayLabel(arr[i - 1].at, loc) !== day ? day : null };
    });
  }, [events, filter, loc]);
  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={t("Live events", "Eventos ao vivo")}>
      <div className="absolute inset-0 bg-black/30 backdrop-blur-[2px]" onClick={onClose} />
      <aside className="pop animate-in absolute inset-y-0 right-0 flex w-full max-w-md flex-col border-l border-line shadow-pop">
        <header className="border-b border-line px-5 pb-4 pt-[max(1rem,env(safe-area-inset-top))]">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">{t("Live events", "Eventos ao vivo")}</h2>
              <p className="mt-0.5 flex items-center gap-2 text-xs text-ink-2">
                <StatusDot status={status} />
                {liveLabel(status, loc)} · {events.length} {events.length === 1 ? t("event", "evento") : t("events", "eventos")}
              </p>
            </div>
            <button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-lg text-ink-2 ring-1 ring-inset ring-line hover:bg-surface-2" aria-label={t("Close", "Fechar")}>
              <IconX size={16} />
            </button>
          </div>
          <p className="mt-3 rounded-lg bg-surface-2 px-3 py-2 text-[11px] leading-snug text-ink-2">{t(STALE_NOTE)}</p>
          <div className="mt-4">
            <Segmented
              label={t("Filter", "Filtro")}
              value={filter}
              onChange={(v) => {
                track("live_events_filter", { filter: v });
                setFilter(v);
              }}
              options={[
                { value: "all", label: t("All", "Todos") },
                { value: "changes", label: t("With changes", "Com alterações") },
                { value: "byd", label: t("Only from BYD", "Só da BYD") },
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
                      <div className="sticky top-0 z-10 -mx-5 bg-bar px-5 pb-2 pt-4 text-xs font-semibold uppercase tracking-wider text-ink-3 first-letter:uppercase">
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
              {t("No events have arrived yet.", "Ainda não chegaram eventos.")}
              <br />
              <span className="text-xs text-ink-3">{t("Lock or unlock the car, or wait for the next check.", "Tranque ou destranque o carro, ou aguarde pela próxima consulta.")}</span>
            </div>
          )}
        </div>
        <footer className="border-t border-line px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Link
            href="/events"
            onClick={onClose}
            className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-surface-2 text-sm font-semibold text-accent ring-1 ring-inset ring-line transition hover:bg-surface-3"
          >
            {t("See and filter all events →", "Ver todos os eventos e filtrar →")}
          </Link>
          <p className="mt-2 text-center text-[11px] text-ink-3">{t("The 100 most recent appear here.", "Aqui aparecem os 100 mais recentes.")}</p>
        </footer>
      </aside>
    </div>
  );
}

export function EventItem({ ev }: { ev: LiveEvent }) {
  const loc = useI18n();
  const { say, seconds, t, timeAgo } = loc;
  const [raw, setRaw] = useState(false);
  const hide = usePrivate();
  const admin = useAdminHint();
  const tone = ev.level === "error" ? "text-critical" : ev.level === "warning" ? "text-warning" : "text-ink";
  const dot = ev.level === "error" ? "bg-critical" : ev.level === "warning" ? "bg-warning" : ev.changes.length ? "bg-accent" : "bg-surface-3";
  return (
    <div className="relative border-b border-line py-3 pl-5 last:border-b-0">
      <span className={`absolute left-0 top-[18px] h-2 w-2 rounded-full ${dot}`} />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className={`text-sm font-medium ${tone}`}>{headline(ev, loc)}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-3">
            <span>{eventTitle(ev, loc)}</span>
            <span>·</span>
            <OriginTag ev={ev} />
            {ev.source === "poll" || ev.source === "refresh" ? <span>{t(SOURCE[ev.source])}</span> : null}
            {admin && ev.source === "mqtt" ? (
              <span className="inline-flex items-center gap-1 font-mono">
                {ev.event} <AdminMark />
              </span>
            ) : admin && DIAGNOSTIC.has(ev.event) ? (
              <AdminMark />
            ) : null}
          </div>
        </div>
        <span className="tabular shrink-0 text-right text-xs text-ink-2" title={new Date(ev.at).toLocaleString(loc.locale)}>
          {seconds(ev.at)}
          <span className="block text-[11px] text-ink-3">{timeAgo(ev.at)}</span>
        </span>
      </div>
      {ev.summary && ev.changes.length ? <p className="mt-1 text-xs text-ink-2">{say(ev.summary)}</p> : null}
      {ev.changes.length ? (
        <ul className="mt-2 space-y-1 rounded-lg bg-surface-2 p-2.5 text-xs">
          {describeChanges(ev.changes, loc).map((d) => {
            return (
              <li key={d.id} className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="inline-flex items-center gap-1 text-ink-2">
                  {d.label} {d.code ? <AdminMark /> : null}
                </span>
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
            <AdminMark />
            {raw ? t("Hide data", "Esconder dados") : t("See received data", "Ver dados recebidos")}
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
  const loc = useI18n();
  const { seconds, t } = loc;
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
          <div className="truncate font-medium">{headline(shown, loc)}</div>
          <div className="text-xs text-ink-2">{t("Updated", "Atualizado")} · {seconds(shown.at)}</div>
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
