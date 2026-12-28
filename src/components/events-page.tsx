"use client";

import { Failure, type Said } from "@/lib/i18n/message";
import { maskJson, usePrivate } from "./sensitive";
import { useCallback, useEffect, useMemo, useState } from "react";
import { track } from "@/lib/analytics/track";
import type { Json } from "@/lib/byd/types";
import type { LiveEvent } from "@/lib/live/types";
import { problem } from "@/lib/i18n";
import { IconBell, IconSearch } from "./icons";
import { EVENT_TITLE, ORIGIN, STALE_NOTE, eventTitle, EventItem, OriginTag, StatusDot, originOf, type Origin, dayLabel, headline, describeChanges, liveLabel, useLive } from "./live";
import { AppHeader, Footer, VehicleSelect } from "./nav";
import { AdminMark, EmptyState, Notice, Segmented, SkeletonCard } from "./ui";
import { useI18n } from "./language";

type Period = "1d" | "7d" | "30d" | "all";
const PERIOD_MS: Record<Period, number> = { "1d": 86_400_000, "7d": 7 * 86_400_000, "30d": 30 * 86_400_000, all: 0 };
const PAGE = 100;

const SELECT =
  "h-10 w-full rounded-lg bg-surface-1 px-3 text-sm text-ink ring-1 ring-inset ring-line focus:outline-none focus:ring-2 focus:ring-accent sm:w-auto";

/** Full event log with filters: every BYD push, check, refresh and connection event the server stored. */
export function EventsPage() {
  const loc = useI18n();
  const { fmt, say, t } = loc;
  const [vehicles, setVehicles] = useState<Json[] | null>(null);
  const [vin, setVin] = useState<string | null>(null);
  const [stored, setStored] = useState<LiveEvent[] | null>(null);
  const [truncated, setTruncated] = useState(false);
  /** The answer has BYD's payloads: only the administrator's, who may also export. */
  const [raw, setRaw] = useState(false);
  const [error, setError] = useState<Said | null>(null);
  const [period, setPeriod] = useState<Period>("7d");
  const [source, setSource] = useState<string>("all");
  const [type, setType] = useState<string>("all");
  const [onlyChanges, setOnlyChanges] = useState(false);
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    fetch("/api/vehicles")
      .then((r) => r.json())
      .then((res: { vehicles?: Json[]; error?: Said }) => {
        if (res.error) throw new Failure(res.error);
        const list = res.vehicles ?? [];
        setVehicles(list);
        const preferred = list.find((v) => v.defaultCar) ?? list[0];
        setVin(preferred ? String(preferred.vin) : null);
      })
      .catch((e: Error) => {
        track("load_error", { page: "events" });
        setError(problem(e));
      });
  }, []);

  const load = useCallback(() => {
    if (!vin) return;
    const since = PERIOD_MS[period] ? Date.now() - PERIOD_MS[period] : 0;
    fetch(`/api/events/${encodeURIComponent(vin)}?since=${since}`)
      .then((r) => r.json())
      .then((res: { events: LiveEvent[]; truncated: boolean; raw?: boolean; error?: Said }) => {
        if (res.error) throw new Failure(res.error);
        setStored(res.events);
        setTruncated(res.truncated);
        setRaw(!!res.raw);
      })
      .catch((e: Error) => {
        track("load_error", { page: "events" });
        setError(problem(e));
      });
  }, [vin, period]);

  useEffect(() => {
    load();
  }, [load]);

  // New events stream in at the top while the page is open.
  const live = useLive(vin, (ev) => setStored((list) => (list && !list.some((x) => x.id === ev.id) ? [...list, ev] : list)));

  const types = useMemo(() => [...new Set((stored ?? []).map((e) => e.event))].sort(), [stored]);
  const q = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    const list = (stored ?? []).filter((e) => {
      if (source !== "all" && originOf(e) !== source) return false;
      if (type !== "all" && e.event !== type) return false;
      if (onlyChanges && !e.changes.length) return false;
      if (onlyErrors && e.level === "info") return false;
      if (q) {
        const text = [headline(e, loc), e.summary && loc.say(e.summary), e.event, EVENT_TITLE[e.event] && loc.t(EVENT_TITLE[e.event]), eventTitle(e, loc), ...describeChanges(e.changes, loc).flatMap((d) => [d.label, d.from, d.to]), ...e.changes.map((c) => c.key)]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
    return list.reverse();
  }, [stored, source, type, onlyChanges, onlyErrors, q, loc]);

  const counts = useMemo(() => {
    const all = stored ?? [];
    return {
      total: all.length,
      changes: all.filter((e) => e.changes.length).length,
      requests: all.filter((e) => originOf(e) === "request").length,
      byd: all.filter((e) => originOf(e) === "byd").length,
      errors: all.filter((e) => e.level !== "info").length,
    };
  }, [stored]);

  const page = filtered.slice(0, shown);
  const reset = () => {
    setSource("all");
    setType("all");
    setOnlyChanges(false);
    setOnlyErrors(false);
    setQuery("");
    setShown(PAGE);
  };
  const filtersOn = source !== "all" || type !== "all" || onlyChanges || onlyErrors || q !== "";

  const hide = usePrivate();
  const exportJson = () => {
    track("events_export");
    const blob = new Blob([JSON.stringify(hide ? maskJson(filtered) : filtered, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${t("events", "eventos")}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <>
      <AppHeader current="events">
        <VehicleSelect vehicles={vehicles} vin={vin} onChange={setVin} />
      </AppHeader>
      <main className="page page-top mx-auto w-full max-w-5xl flex-1 px-4 pb-6 pt-6 sm:px-6 sm:pt-8 desk:max-w-none">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t("Events", "Eventos")}</h1>
            <p className="mt-1.5 flex items-center gap-2 text-sm text-ink-2">
              <StatusDot status={live.status} />
              {liveLabel(live.status, loc)} · {t("everything the server received from the car and from BYD", "tudo o que o servidor recebeu do carro e da BYD")}
            </p>
          </div>
          {raw ? (
            <button
              onClick={exportJson}
              disabled={!filtered.length}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-ink-2 ring-1 ring-inset ring-line transition hover:bg-surface-2 hover:text-ink disabled:opacity-50"
            >
              <AdminMark />
              {t("Export JSON", "Exportar JSON")}
            </button>
          ) : null}
        </div>

        <div className="mb-4">
          <Notice tone="neutral">{t(STALE_NOTE)}</Notice>
          <dl className="glass mt-3 grid gap-2 rounded-2xl p-4 text-xs sm:grid-cols-3">
            {(["request", "byd", "panel"] as Origin[]).map((k) => (
              <div key={k} className="flex items-start gap-2">
                <dt className="shrink-0 pt-px">
                  <OriginTag origin={k} />
                </dt>
                <dd className="text-ink-2">{t(ORIGIN[k].hint)}</dd>
              </div>
            ))}
          </dl>
        </div>

        {error ? (
          <Notice tone="critical">
            <span className="font-medium">{t("The events couldn't be loaded.", "Não foi possível carregar os eventos.")}</span> <span className="text-ink-2">{say(error)}</span>
          </Notice>
        ) : null}

        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {[
            { label: t("Events", "Eventos"), v: counts.total, on: () => reset() },
            { label: t("Requests to the car", "Pedidos ao carro"), v: counts.requests, on: () => (track("events_filter", { filter: "source" }), reset(), setSource("request")) },
            { label: t("From BYD", "Da BYD"), v: counts.byd, on: () => (track("events_filter", { filter: "source" }), reset(), setSource("byd")) },
            { label: t("With changes", "Com alterações"), v: counts.changes, on: () => (track("events_filter", { filter: "changes" }), reset(), setOnlyChanges(true)) },
            { label: t("Errors and alerts", "Erros e alertas"), v: counts.errors, on: () => (track("events_filter", { filter: "errors" }), reset(), setOnlyErrors(true)) },
          ].map((k) => (
            <button key={k.label} onClick={k.on} className="glass relative rounded-2xl p-4 text-left transition hover:bg-surface-3">
              <div className="text-xs font-medium text-ink-2">{k.label}</div>
              <div className="tabular mt-1 text-2xl font-semibold tracking-tight">{fmt(k.v, "", 0)}</div>
            </button>
          ))}
        </div>

        <section className="pop sticky top-0 z-20 -mx-4 mb-4 px-4 py-3 sm:top-3 sm:mx-0 sm:rounded-2xl">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <label className="relative flex-1">
              <span className="sr-only">{t("Search events", "Pesquisar eventos")}</span>
              <IconSearch size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
              <input
                value={query}
                onChange={(e) => {
                  if (!query && e.target.value) track("events_filter", { filter: "search" }); // once per search, never the text
                  setQuery(e.target.value);
                  setShown(PAGE);
                }}
                placeholder={t("Search (e.g. locked, door, battery, charging)…", "Pesquisar (ex.: trancado, porta, bateria, carga)…")}
                className="h-10 w-full rounded-lg bg-surface-1 pl-9 pr-3 text-sm outline-none ring-1 ring-inset ring-line focus:ring-2 focus:ring-accent"
              />
            </label>
            <Segmented
              label={t("Period", "Período")}
              value={period}
              onChange={(v) => {
                track("events_filter", { filter: "period" });
                setPeriod(v);
                setShown(PAGE);
              }}
              options={[
                { value: "1d", label: t("24 h", "24 h") },
                { value: "7d", label: t("7 days", "7 dias") },
                { value: "30d", label: t("30 days", "30 dias") },
                { value: "all", label: t("All", "Tudo") },
              ]}
            />
          </div>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <select aria-label={t("Source", "Origem")} value={source} onChange={(e) => (track("events_filter", { filter: "source" }), setSource(e.target.value), setShown(PAGE))} className={SELECT}>
              <option value="all">{t("All sources", "Todas as origens")}</option>
              {(["request", "byd", "panel"] as Origin[]).map((k) => (
                <option key={k} value={k}>
                  {t(ORIGIN[k].label)}
                </option>
              ))}
            </select>
            <select aria-label={t("Event type", "Tipo de evento")} value={type} onChange={(e) => (track("events_filter", { filter: "type" }), setType(e.target.value), setShown(PAGE))} className={SELECT}>
              <option value="all">{t("All types", "Todos os tipos")}</option>
              {types.map((id) => (
                <option key={id} value={id}>
                  {EVENT_TITLE[id] ? t(EVENT_TITLE[id]) : id}
                </option>
              ))}
            </select>
            <div className="flex flex-wrap gap-2">
              <Toggle on={onlyChanges} onClick={() => (track("events_filter", { filter: "changes" }), setOnlyChanges((v) => !v), setShown(PAGE))}>
                {t("Only with changes", "Só com alterações")}
              </Toggle>
              <Toggle on={onlyErrors} onClick={() => (track("events_filter", { filter: "errors" }), setOnlyErrors((v) => !v), setShown(PAGE))}>
                {t("Only errors and alerts", "Só erros e alertas")}
              </Toggle>
            </div>
            {filtersOn ? (
              <button onClick={reset} className="text-sm font-semibold text-accent hover:underline pointer-coarse:py-2 sm:ml-auto">
                {t("Clear filters", "Limpar filtros")}
              </button>
            ) : null}
          </div>
        </section>

        <p className="mb-2 px-1 text-xs text-ink-2">
          {stored ? t(`${fmt(filtered.length, "", 0)} of ${fmt(stored.length, "", 0)} events`, `${fmt(filtered.length, "", 0)} de ${fmt(stored.length, "", 0)} eventos`) : t("Loading…", "A carregar…")}
          {truncated ? t(" · showing the 5000 most recent of this period", " · a mostrar os 5000 mais recentes deste período") : ""}
        </p>

        {!stored && !error ? <SkeletonCard lines={8} /> : null}
        {stored ? (
          <div className="glass relative rounded-3xl px-4 sm:px-5">
            {page.length ? (
              <ol>
                {page.map((ev, i) => {
                  const day = dayLabel(ev.at, loc);
                  const header = i === 0 || dayLabel(page[i - 1].at, loc) !== day ? day : null;
                  return (
                    <li key={ev.id}>
                      {header ? <div className="pb-1 pt-4 text-xs font-semibold uppercase tracking-wider text-ink-3 first-letter:uppercase">{header}</div> : null}
                      <EventItem ev={ev} />
                    </li>
                  );
                })}
              </ol>
            ) : (
              <EmptyState icon={<IconBell />} title={filtersOn ? t("No events with these filters", "Nenhum evento com estes filtros") : t("No events in this period yet", "Ainda sem eventos neste período")}>
                {filtersOn ? t("Try clearing the filters or choosing a longer period.", "Experimente limpar os filtros ou escolher um período maior.") : t("Events appear here as soon as the server receives something from the car.", "Os eventos aparecem aqui assim que o servidor recebe algo do carro.")}
              </EmptyState>
            )}
            {filtered.length > shown ? (
              <div className="border-t border-line py-3 text-center">
                <button onClick={() => setShown((n) => n + PAGE)} className="text-sm font-semibold text-accent hover:underline pointer-coarse:py-2">
                  {t(`Show ${Math.min(PAGE, filtered.length - shown)} more (${fmt(filtered.length - shown, "", 0)} left)`, `Mostrar mais ${Math.min(PAGE, filtered.length - shown)} (${fmt(filtered.length - shown, "", 0)} por ver)`)}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </main>
      <Footer />
    </>
  );
}

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`h-10 rounded-lg px-3 text-sm font-medium ring-1 ring-inset transition ${on ? "bg-accent/12 text-accent ring-accent/40" : "bg-surface-1 text-ink-2 ring-line hover:text-ink"}`}
    >
      {on ? "✓ " : ""}
      {children}
    </button>
  );
}
