"use client";

import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { track } from "@/lib/analytics/track";
import type { Json } from "@/lib/byd/types";
import type { ChargeSession, HistoryReport, PeriodStats, Snapshot, Trip } from "@/lib/history/types";
import { breakdownLabel, monthLabel, periodLabel, weekLabel, type BreakdownKind } from "@/lib/history/period";
import { problem, type I18n } from "@/lib/i18n";
import { pair, type Pair } from "@/lib/i18n/lang";
import { cleanNumber } from "./number-input";
import { DailyChart, SocChart, type DailyMetric } from "./charts";
import { IconBattery, IconBolt, IconChart, IconEuro, IconExternal, IconChevron, IconLeaf, IconPin, IconPlug, IconRoute } from "./icons";
import { MapsButton } from "./maps-button";
import { TripMap } from "./trip-map";
import { AdminMark, Card, EmptyState, Notice, Pill, Segmented, Skeleton, SkeletonCard, useTick } from "./ui";
import { AppHeader, Footer, VehicleSelect } from "./nav";
import { LiveEvents, useLive } from "./live";
import { useI18n } from "./language";


function duration(ms: number): string {
  const m = Math.round(ms / 60_000);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
}

const DAY = { weekday: "short", day: "2-digit", month: "short" } as const;

export function History() {
  const { say, t } = useI18n();
  const [vehicles, setVehicles] = useState<Json[] | null>(null);
  const [vin, setVin] = useState<string | null>(null);
  const [report, setReport] = useState<HistoryReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState<string | null>(null);
  useTick();

  useEffect(() => {
    fetch("/api/vehicles")
      .then((r) => r.json())
      .then((res: { vehicles?: Json[]; error?: string; offline?: boolean; warning?: string }) => {
        if (res.error) throw new Error(res.error);
        setOffline(res.offline ? (res.warning ?? "BYD indisponível") : null);
        const list = res.vehicles ?? [];
        setVehicles(list);
        const preferred = list.find((v) => v.defaultCar) ?? list[0];
        setVin(preferred ? String(preferred.vin) : null);
      })
      .catch((e: Error) => {
        track("load_error", { page: "history" });
        setError(problem(e));
      });
  }, []);

  const [reloadKey, setReloadKey] = useState(0);
  const [period, setPeriod] = useState("all");
  const [loading, setLoading] = useState(false);
  // A new reading in the history (or a full refresh) re-reads the report straight away.
  const live = useLive(vin, (ev) => {
    if (ev.event === "history" || ev.source === "refresh") setReloadKey((k) => k + 1);
  });

  useEffect(() => {
    if (!vin) return;
    const load = () =>
      fetch(`/api/history/${encodeURIComponent(vin)}?period=${encodeURIComponent(period)}`)
        .then((r) => r.json())
        .then((res: HistoryReport & { error?: string }) => {
          if (res.error) throw new Error(res.error);
          setReport(res);
          setError(null);
        })
        .catch((e: Error) => {
          track("load_error", { page: "history" });
          setError(problem(e));
        })
        .finally(() => setLoading(false));
    void load();
  }, [vin, reloadKey, period]);
  // Only while the live stream is down: new readings arrive through it otherwise.
  const liveDown = live.status !== "open" && live.status !== "snapshot";
  useEffect(() => {
    if (!vin || !liveDown) return;
    const id = setInterval(() => setReloadKey((k) => k + 1), 60_000);
    return () => clearInterval(id);
  }, [vin, liveDown]);

  return (
    <>
      <AppHeader current="history">
        <VehicleSelect vehicles={vehicles} vin={vin} onChange={setVin} />
        <LiveEvents events={live.events} status={live.status} backlogMax={live.backlogMax} />
      </AppHeader>
      <main className="page page-top mx-auto w-full max-w-7xl flex-1 px-4 pb-6 pt-6 sm:px-6 sm:pt-8 desk:max-w-none">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t("History", "Histórico")}</h1>
            <p className="mt-1.5 text-sm text-ink-2">{t("Charges, trips and consumption recorded by this dashboard", "Cargas, viagens e consumo registados por este painel")}</p>
          </div>
        </div>

        {offline && !error ? (
          <div className="mb-4">
            <Notice tone="warning">
              <span className="font-medium">{t("No connection to BYD right now.", "Sem ligação à BYD neste momento.")}</span>{" "}
              <span className="text-ink-2">{t("The history below comes from the data stored by the dashboard.", "O histórico abaixo vem dos dados guardados pelo painel.")} {say(offline)}</span>
            </Notice>
          </div>
        ) : null}
        {error ? (
          <Notice tone="critical">
            <span className="font-medium">{t("The history couldn't be loaded.", "Não foi possível carregar o histórico.")}</span> <span className="text-ink-2">{say(error)}</span>
          </Notice>
        ) : null}
        {!report && !error ? (
          <div className="space-y-4">
            <Skeleton className="h-14 w-full rounded-2xl" />
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} className="h-24 rounded-2xl" />
              ))}
            </div>
            <SkeletonCard className="h-72" />
          </div>
        ) : null}
        {report ? <Report
            r={report}
            onReload={() => setReloadKey((k) => k + 1)}
            onPeriod={(id) => {
              setLoading(true);
              setPeriod(id);
            }}
            loading={loading}
          /> : null}
      </main>
      <Footer />
    </>
  );
}

function CollectorBanner({ r }: { r: HistoryReport }) {
  const { fmt, fmtDate, say, t, time } = useI18n();
  const c = r.collector;
  const travelling = c.next.state === "travel";
  const mqtt = c.mqtt === "connected" ? t("connected", "ligadas") : c.mqtt === "connecting" ? t("connecting…", "a ligar…") : c.mqtt === "error" ? t("unavailable", "indisponíveis") : t("off", "desligadas");
  return (
    <div className="glass animate-in relative flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl px-4 py-3 text-sm">
      <span className="flex items-center gap-2 font-medium">
        <span className="relative flex h-2.5 w-2.5">
          {c.running ? <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-good opacity-60" /> : null}
          <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${c.running ? "bg-good" : travelling ? "bg-warning" : "bg-critical"}`} />
        </span>
        {c.running ? t("Recording", "A gravar") : travelling ? t("Travel Mode on", "Modo Viagem ligado") : t("Recording stopped", "Coletor parado")}
      </span>
      {r.admin ? (
        <span className="inline-flex items-center gap-1.5">
          <Meta label={t("Real-time notifications", "Notificações em tempo real")} value={mqtt} /> <AdminMark />
        </span>
      ) : null}
      <Meta
        label={t("Car check", "Consulta ao carro")}
        value={[
          travelling ? t("only with Refresh", "só com Atualizar") : c.pollMinutes > 0 ? t(`every ${c.pollMinutes} min`, `a cada ${c.pollMinutes} min`) : t("off", "desligada"),
          c.lastPoll ? t(`last at ${time(c.lastPoll)}`, `última às ${time(c.lastPoll)}`) : null,
        ]
          .filter(Boolean)
          .join(", ")}
      />
      <Meta label={t("Readings", "Leituras")} value={r.since ? t(`${fmt(r.snapshots, "", 0)} since ${fmtDate(r.since)}`, `${fmt(r.snapshots, "", 0)} desde ${fmtDate(r.since)}`) : fmt(r.snapshots, "", 0)} />
      {c.lastError ? (
        <span className="text-serious">
          {say(c.lastError)} <span className="ml-1 inline-flex align-[-2px]"><AdminMark /></span>
        </span>
      ) : c.next.state === "paused" ? (
        <span className="text-serious">{t("Paused: BYD refused the last login. Press Refresh on the Now page to try again.", "Em pausa: a BYD recusou o último login. Carrega em Atualizar na página Agora para tentar de novo.")}</span>
      ) : null}
    </div>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <span className="text-ink-2">
      {label}: <span className="text-ink">{value}</span>
    </span>
  );
}

function Kpi({ icon, label, value, hint }: { icon: ReactNode; label: string; value: string; hint?: string }) {
  return (
    <div className="glass animate-in relative rounded-2xl p-4">
      <div className="flex items-center gap-2 text-xs font-medium text-ink-2">
        <span className="grid h-6 w-6 place-items-center rounded-md bg-surface-2 text-ink-2">{icon}</span>
        {label}
      </div>
      <div className="tabular mt-3 text-2xl font-semibold tracking-tight">{value}</div>
      {hint ? <div className="mt-0.5 text-xs text-ink-2">{hint}</div> : null}
    </div>
  );
}

function Report({ r, onPeriod, loading, onReload }: { r: HistoryReport; onPeriod: (id: string) => void; loading: boolean; onReload: () => void }) {
  const loc = useI18n();
  const { fmt, money, t } = loc;
  const cur = r.currency;
  const empty = !r.periods.months.length;
  const none = !empty && !r.trips.length && !r.charges.length;
  const label = periodLabel(r.period, loc.lang);
  const [metric, setMetric] = useState<DailyMetric>("km");
  const [mapTrip, setMapTrip] = useState<number | null>(null);
  const showOnMap = (start: number) => {
    track("trip_map_open");
    setMapTrip(start);
    document.getElementById("trip-map")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return (
    <div className="space-y-4">
      <CollectorBanner r={r} />

      {empty ? null : <PeriodBar r={r} onChange={onPeriod} loading={loading} />}
      {none ? (
        <Notice tone="neutral">
          <span className="font-medium">{r.period.kind === "week" ? t("No trips or charges this week.", "Sem viagens nem cargas nesta semana.") : t("No trips or charges this month.", "Sem viagens nem cargas neste mês.")}</span>
        </Notice>
      ) : null}

      {empty ? (
        <Card>
          <EmptyState icon={<IconChart />} title={t("No history yet", "Ainda sem histórico")}>
            {t("BYD's cloud keeps no history of charges or trips, so the dashboard builds its own from now on. Leave the server running: every charge and every trip will appear here. Earlier charges and trips can't be recovered.", "A nuvem da BYD não guarda histórico de cargas nem de viagens, por isso o painel constrói o seu a partir de agora. Deixe o servidor a correr: cada carga e cada viagem passam a aparecer aqui. Cargas e viagens anteriores não podem ser recuperadas.")}
          </EmptyState>
        </Card>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
        <Kpi icon={<IconRoute size={14} />} label={t("Distance", "Distância")} value={fmt(r.totals.km, "km")} hint={r.totals.trips === 1 ? t("1 trip", "1 viagem") : t(`${r.totals.trips} trips`, `${r.totals.trips} viagens`)} />
        <Kpi icon={<IconBattery size={14} />} label={t("Energy used", "Energia gasta")} value={fmt(r.totals.kwhUsed, "kWh")} />
        <Kpi icon={<IconLeaf size={14} />} label={t("Average consumption", "Consumo médio")} value={fmt(r.totals.kwhPer100)} hint="kWh/100 km" />
        <Kpi icon={<IconPlug size={14} />} label={t("Energy charged", "Energia carregada")} value={fmt(r.totals.kwhCharged, "kWh")} hint={r.totals.charges === 1 ? t("1 charge", "1 carga") : t(`${r.totals.charges} charges`, `${r.totals.charges} cargas`)} />
        <Kpi
          icon={<IconEuro size={14} />}
          label={t("Cost of trips", "Custo das viagens")}
          value={money(r.totals.cost, cur)}
          hint={r.pricePerKwh !== null ? t(`Default ${money(r.pricePerKwh, cur)}/kWh`, `Padrão ${money(r.pricePerKwh, cur)}/kWh`) : t("Default price in Settings", "Preço padrão em Definições")}
        />
        <Kpi
          icon={<IconEuro size={14} />}
          label={t("Cost per 100 km", "Custo por 100 km")}
          value={money(r.totals.costPer100, cur)}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card
          title={metric === "km" ? t("Kilometres per day", "Quilómetros por dia") : t("Energy used per day", "Energia gasta por dia")}
          icon={<IconChart size={16} />}
          subtitle={r.period.kind === "all" ? t("Last 30 days", "Últimos 30 dias") : label}
          className="lg:col-span-2"
          action={
            <Segmented
              label={t("Metric", "Métrica")}
              value={metric}
              onChange={(m) => {
                track("chart_metric", { metric: m });
                setMetric(m);
              }}
              options={[
                { value: "km", label: "km" },
                { value: "kwhUsed", label: "kWh" },
              ]}
            />
          }
        >
          <div className="mt-6">
            <DailyChart days={r.days} keys={r.chartDays} metric={metric} currency={cur} />
          </div>
        </Card>
        <Card title={r.breakdown.kind === "month" ? t("By month", "Por mês") : r.breakdown.kind === "week" ? t("By week", "Por semana") : t("By day", "Por dia")} icon={<IconChart size={16} />}>
          <BreakdownTable rows={r.breakdown.rows} kind={r.breakdown.kind} currency={cur} />
        </Card>
      </div>

      {r.socSeries.length > 1 ? (
        <Card title={t("Battery level", "Nível da bateria")} icon={<IconBattery size={16} />} subtitle={r.period.kind === "all" ? t("Last 14 days, from the recorded readings", "Últimos 14 dias, a partir das leituras gravadas") : t(`${label}, from the recorded readings`, `${label}, a partir das leituras gravadas`)}>
          <div className="mt-6">
            <SocChart series={r.socSeries} />
          </div>
        </Card>
      ) : null}

      <Card
        title={t("Charges", "Cargas")}
        icon={<IconBolt size={16} />}
        subtitle={
          r.capacitySource === "default"
            ? t(`kWh estimated from the battery's change (capacity ${fmt(r.capacityKwh, "kWh")}, default value: set yours in Settings)`, `kWh estimados pela variação da bateria (capacidade ${fmt(r.capacityKwh, "kWh")}, valor padrão: indica a tua em Definições)`)
            : t(`kWh estimated from the battery's change (capacity ${fmt(r.capacityKwh, "kWh")})`, `kWh estimados pela variação da bateria (capacidade ${fmt(r.capacityKwh, "kWh")})`)
        }
        padded={false}
      >
        <ChargeTable key={r.period.id} charges={r.charges} currency={cur} vin={r.vin} onPriceChange={onReload} />
      </Card>

      {r.trips.length ? <TripMapCard trips={r.trips} selected={mapTrip} onSelect={setMapTrip} /> : null}

      <Card title={t("Trips", "Viagens")} icon={<IconRoute size={16} />} subtitle={t("Consumption worked out from the battery's change between departure and arrival", "Consumo calculado pela variação da bateria entre a partida e a chegada")} padded={false}>
        <TripTable key={r.period.id} trips={r.trips} currency={cur} onShow={showOnMap} admin={!!r.admin} vin={r.vin} onPriceChange={onReload} />
      </Card>
    </div>
  );
}

function BreakdownTable({ rows, kind, currency }: { rows: PeriodStats[]; kind: BreakdownKind; currency: string }) {
  const loc = useI18n();
  const { fmt, money, t } = loc;
  if (!rows.length) return <EmptyState icon={<IconChart />} title={t("No data in this period", "Sem dados neste período")} />;
  return (
    <table className="tabular w-full text-sm">
      <thead className="text-xs text-ink-3">
        <tr>
          <th className="pb-2 text-left font-medium">{kind === "month" ? t("Month", "Mês") : kind === "week" ? t("Week", "Semana") : t("Day", "Dia")}</th>
          <th className="pb-2 text-right font-medium">km</th>
          <th className="pb-2 text-right font-medium">kWh/100</th>
          <th className="pb-2 text-right font-medium">{t("Charged", "Carregado")}</th>
          <th className="pb-2 text-right font-medium">{t("Cost", "Custo")}</th>
        </tr>
      </thead>
      <tbody>
        {[...rows].reverse().map((m) => (
          <tr key={m.key} className="border-t border-line">
            <td className="py-2.5 font-medium">{breakdownLabel(kind, m.key, loc.lang)}</td>
            <td className="py-2.5 text-right">{fmt(m.km)}</td>
            <td className="py-2.5 text-right">{fmt(m.kwhPer100)}</td>
            <td className="py-2.5 text-right">{fmt(m.kwhCharged, "kWh")}</td>
            <td className="py-2.5 text-right">{money(m.cost, currency)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Tudo / Mês / Semana, the period itself and previous/next; only periods with trips or charges are offered. */
function PeriodBar({ r, onChange, loading }: { r: HistoryReport; onChange: (id: string) => void; loading: boolean }) {
  const loc = useI18n();
  const { t } = loc;
  const kind = r.period.kind;
  const list = kind === "month" ? r.periods.months.map((k) => `m:${k}`) : kind === "week" ? r.periods.weeks.map((k) => `w:${k}`) : [];
  if (kind !== "all" && !list.includes(r.period.id)) list.unshift(r.period.id);
  list.sort().reverse();
  const at = list.indexOf(r.period.id);
  const older = at >= 0 && at < list.length - 1 ? list[at + 1] : null;
  const newer = at > 0 ? list[at - 1] : null;
  const pick = (k: "all" | "month" | "week") => {
    track("history_period", { period: k });
    if (k === "all") return onChange("all");
    const first = k === "month" ? r.periods.months[0] : r.periods.weeks[0];
    if (first) onChange(`${k === "month" ? "m" : "w"}:${first}`);
  };
  const nav = "grid h-9 w-9 shrink-0 place-items-center rounded-lg text-ink-2 ring-1 ring-inset ring-line transition hover:bg-surface-2 hover:text-ink disabled:opacity-40 disabled:hover:bg-transparent";
  return (
    <div className="glass flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3">
      <Segmented
        label={t("Period", "Período")}
        value={kind}
        onChange={pick}
        options={[
          { value: "all", label: t("All", "Tudo") },
          { value: "month", label: t("Month", "Mês") },
          { value: "week", label: t("Week", "Semana") },
        ]}
      />
      {kind === "all" ? (
        <span className="text-sm text-ink-2">{t("All history · daily chart of the last 30 days", "Todo o histórico · gráfico diário dos últimos 30 dias")}</span>
      ) : (
        <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
          <button className={nav} onClick={() => older && onChange(older)} disabled={!older} aria-label={kind === "month" ? t("Previous month", "Mês anterior") : t("Previous week", "Semana anterior")}>
            <IconChevron size={16} className="rotate-90" />
          </button>
          <select
            aria-label={kind === "month" ? t("Choose month", "Escolher mês") : t("Choose week", "Escolher semana")}
            value={r.period.id}
            onChange={(e) => onChange(e.target.value)}
            className="h-9 min-w-0 flex-1 rounded-lg bg-surface-1 px-3 text-sm text-ink ring-1 ring-inset ring-line sm:w-64 sm:flex-none"
          >
            {list.map((id) => (
              <option key={id} value={id}>
                {kind === "month" ? monthLabel(id.slice(2), loc.lang) : weekLabel(id.slice(2), loc.lang)}
              </option>
            ))}
          </select>
          <button className={nav} onClick={() => newer && onChange(newer)} disabled={!newer} aria-label={kind === "month" ? t("Next month", "Mês seguinte") : t("Next week", "Semana seguinte")}>
            <IconChevron size={16} className="-rotate-90" />
          </button>
        </div>
      )}
      {loading ? <span className="text-xs text-ink-3">{t("Loading…", "A carregar…")}</span> : null}
    </div>
  );
}

const TH = "px-3 py-2.5 font-medium first:pl-5 last:pr-5";
const TD = "px-3 py-3 first:pl-5 last:pr-5";

/** The pages of a long list, newest first; going back to a page that no longer exists shows the last one. */
function usePages<T>(all: T[], size: number) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(all.length / size));
  const current = Math.min(page, pages - 1);
  return { rows: all.slice(current * size, (current + 1) * size), pager: { total: all.length, size, pages, current, onPage: setPage } };
}

const PAGE_BUTTON = "h-9 whitespace-nowrap rounded-lg px-2.5 font-medium sm:px-3 text-ink-2 ring-1 ring-inset ring-line transition hover:bg-surface-2 hover:text-ink disabled:opacity-40";

function Pager({ list, total, size, pages, current, onPage }: { list: "charges" | "trips"; total: number; size: number; pages: number; current: number; onPage: (page: number) => void }) {
  const { fmt, t } = useI18n();
  const bar = useRef<HTMLDivElement>(null);
  if (pages <= 1) return null;
  // The buttons are below the list: start the new page at its first row when that one is off the screen.
  const go = (page: number) => {
    onPage(page);
    const card = bar.current?.closest("section");
    if (card && card.getBoundingClientRect().top < 0) card.scrollIntoView({ block: "start" });
  };
  return (
    <div ref={bar} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-line px-5 py-3 text-sm">
      <span className="tabular whitespace-nowrap text-xs text-ink-2">
        {current * size + 1}–{Math.min(total, (current + 1) * size)} {t("of", "de")} {fmt(total, "", 0)}
      </span>
      <div className="ml-auto flex items-center gap-2">
        <button onClick={() => go(current - 1)} disabled={current === 0} className={PAGE_BUTTON}>
          {t("← Previous", "← Anterior")}
        </button>
        <span className="tabular hidden text-xs text-ink-2 sm:inline">
          {t(`Page ${current + 1} of ${pages}`, `Página ${current + 1} de ${pages}`)}
        </span>
        <button
          onClick={() => {
            track("list_more", { list });
            go(current + 1);
          }}
          disabled={current >= pages - 1}
          className={PAGE_BUTTON}
        >
          {t("Next →", "Seguinte →")}
        </button>
      </div>
    </div>
  );
}

function KindPill({ kind }: { kind: "AC" | "DC" | null }) {
  const { t } = useI18n();
  if (!kind) return <span className="text-ink-3">—</span>;
  return kind === "DC" ? (
    <Pill tone="accent" icon={<IconBolt size={12} />}>
      {t("Fast DC", "DC rápido")}
    </Pill>
  ) : (
    <Pill tone="neutral" icon={<IconPlug size={12} />}>
      AC
    </Pill>
  );
}

/** Range the charge added, as the car showed it. ≈ marks the ones worked out from the battery %. */
function KmAdded({ c }: { c: ChargeSession }) {
  const { fmt, t } = useI18n();
  if (c.kmAdded === null) return <span className="text-ink-3">—</span>;
  return (
    <span
      title={
        c.kmEstimated
          ? t("Estimated from the percentage charged: the car didn't give the range at the start and end of this charge", "Estimativa pela percentagem carregada: o carro não indicou a autonomia no início e no fim desta carga")
          : t("Range shown by the car at the end of the charge minus the one at the start", "Autonomia indicada pelo carro no fim da carga menos a do início")
      }
    >
      {c.kmEstimated ? <span className="text-ink-3">≈ </span> : null}+{fmt(c.kmAdded, "km", 0)}
    </span>
  );
}

/**
 * One figure of a charge or trip on the phone: label, value and a small note, always in that order,
 * so both lists line up on the same three columns.
 */
function Figure({ label, note, children }: { label: string; note?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] text-ink-3">{label}</div>
      <div className="mt-0.5 whitespace-nowrap font-medium text-ink">{children}</div>
      {note ? <div className="text-[11px] leading-snug text-ink-3">{note}</div> : null}
    </div>
  );
}

/** Third column: the cost, on the right. On very narrow phones, and while its price is edited, it takes its own line. */
function CostFigure({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="col-span-2 flex items-start justify-between gap-3 min-[390px]:col-span-1 min-[390px]:block min-[390px]:text-right has-[form]:col-span-full has-[form]:flex has-[form]:text-left">
      <div className="text-[11px] text-ink-3">{t("Cost", "Custo")}</div>
      <div className="min-[390px]:mt-0.5">{children}</div>
    </div>
  );
}

/** Opens and closes the map of where a charge took place. */
function PlaceButton({ c, open, onToggle }: { c: ChargeSession; open: boolean; onToggle: () => void }) {
  const { t } = useI18n();
  if (c.lat === null || c.lon === null)
    return (
      <span className="text-xs text-ink-3" title={t("The car gave no position while it was parked for this charge", "O carro não deu nenhuma posição enquanto esteve parado nesta carga")}>
        {t("No location", "Sem localização")}
      </span>
    );
  return (
    <button onClick={onToggle} aria-expanded={open} className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-accent hover:underline pointer-coarse:py-2">
      <IconPin size={12} /> {open ? t("Hide map", "Esconder mapa") : t("See on map", "Ver no mapa")}
    </button>
  );
}

/** Where a charge took place: map, coordinates and Google Maps. Blurred in privacy mode. */
function ChargePlace({ c }: { c: ChargeSession }) {
  const { t } = useI18n();
  const { lat, lon } = c;
  const points = useMemo(() => (lat === null || lon === null ? [] : [{ lat, lon }]), [lat, lon]);
  if (lat === null || lon === null) return null;
  return (
    <div className="private-text">
      <TripMap points={points} height={220} label={t("Place of the charge on the map", "Local da carga no mapa")} />
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        <span className="tabular font-mono text-ink-2">
          {lat.toFixed(5)}, {lon.toFixed(5)}
        </span>
        {c.placeApprox ? <span className="text-ink-3">{t("≈ from a nearby reading with the same odometer", "≈ de uma leitura vizinha com o mesmo conta-km")}</span> : null}
        <MapsButton from="charge" url={`https://www.google.com/maps?q=${lat},${lon}`} className="ml-auto inline-flex items-center gap-0.5 font-medium text-accent hover:underline pointer-coarse:py-2">
          {t("Open in Google Maps", "Abrir no Google Maps")} <IconExternal size={11} />
        </MapsButton>
      </div>
    </div>
  );
}

const FIGURES = "tabular mt-3 grid grid-cols-2 gap-x-2 gap-y-2.5 text-[13px] min-[390px]:grid-cols-[5.5rem_1fr_auto] sm:grid-cols-3";

const CHARGE_PAGE = 10;

function ChargeTable({ charges: all, currency, vin, onPriceChange }: { charges: ChargeSession[]; currency: string; vin: string; onPriceChange: () => void }) {
  const { date, fmt, t, time } = useI18n();
  const { rows: charges, pager } = usePages(all, CHARGE_PAGE);
  const [mapOpen, setMapOpen] = useState<number | null>(null);
  const toggleMap = (start: number) => {
    if (mapOpen !== start) track("charge_map_open");
    setMapOpen(mapOpen === start ? null : start);
  };
  if (!all.length)
    return (
      <EmptyState icon={<IconBolt />} title={t("No charges recorded yet", "Nenhuma carga registada ainda")}>
        {t("Charges appear here as soon as the car starts charging with the server running.", "As cargas aparecem aqui assim que o carro começar a carregar com o servidor a correr.")}
      </EmptyState>
    );
  return (
    <>
      {/* Mobile: cards */}
      <ul className="divide-y divide-line border-t border-line lg:hidden">
        {charges.map((c) => (
          <li key={c.start} className="px-5 py-3.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-medium first-letter:uppercase">{date(c.start, DAY)}</span>
              <span className="tabular whitespace-nowrap text-sm font-semibold">{fmt(c.kwh, "kWh")}</span>
            </div>
            <div className="tabular mt-0.5 flex items-baseline justify-between gap-3 text-xs text-ink-2">
              <span>
                {c.approximate ? "≈ " : ""}
                {time(c.start)}–{time(c.end)} · {duration(c.end - c.start)}
              </span>
              <span className="whitespace-nowrap">
                <KmAdded c={c} />
              </span>
            </div>
            <div className={FIGURES}>
              <Figure label={t("Battery", "Bateria")}>
                {c.socStart}% → {c.socEnd}%
              </Figure>
              <Figure label={t("Power", "Potência")} note={c.kind === "DC" ? t("Fast DC", "DC rápido") : c.kind}>
                {fmt(c.maxPowerKw ?? c.avgPowerKw, "kW")}
              </Figure>
              <CostFigure>
                <PriceCost kind="charge" item={c} currency={currency} vin={vin} onSaved={onPriceChange} />
              </CostFigure>
            </div>
            <div className="mt-2">
              <PlaceButton c={c} open={mapOpen === c.start} onToggle={() => toggleMap(c.start)} />
            </div>
            {mapOpen === c.start ? (
              <div className="mt-2">
                <ChargePlace c={c} />
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {/* Desktop: table */}
      <div className="hidden overflow-x-auto lg:block">
        <table className="tabular w-full text-sm">
          <thead className="border-y border-line bg-surface-2/60 text-xs text-ink-2">
            <tr>
              <th className={`${TH} text-left`}>{t("Date", "Data")}</th>
              <th className={`${TH} text-left`}>{t("Time", "Horário")}</th>
              <th className={`${TH} text-right`}>{t("Duration", "Duração")}</th>
              <th className={`${TH} text-left`}>{t("Battery", "Bateria")}</th>
              <th className={`${TH} text-right`}>{t("Energy", "Energia")}</th>
              <th className={`${TH} text-right`}>{t("Km added", "Km adicionados")}</th>
              <th className={`${TH} text-right`}>{t("Power", "Potência")}</th>
              <th className={`${TH} text-left`}>{t("Type", "Tipo")}</th>
              <th className={`${TH} text-right`}>{t("Cost", "Custo")}</th>
              <th className={`${TH} text-right`}>{t("Place", "Local")}</th>
            </tr>
          </thead>
          <tbody>
            {charges.map((c) => (
              <Fragment key={c.start}>
                <tr className="border-b border-line transition last:border-b-0 hover:bg-surface-2/60">
                  <td className={`${TD} font-medium first-letter:uppercase`}>{date(c.start, DAY)}</td>
                  <td className={`${TD} text-ink-2`}>
                    {c.approximate ? "≈ " : ""}
                    {time(c.start)} – {time(c.end)}
                  </td>
                  <td className={`${TD} text-right`}>{duration(c.end - c.start)}</td>
                  <td className={TD}>
                    <SocRange from={c.socStart} to={c.socEnd} />
                  </td>
                  <td className={`${TD} text-right font-semibold`}>{fmt(c.kwh, "kWh")}</td>
                  <td className={`${TD} whitespace-nowrap text-right`}>
                    <KmAdded c={c} />
                  </td>
                  <td className={`${TD} text-right`}>{fmt(c.maxPowerKw ?? c.avgPowerKw, "kW")}</td>
                  <td className={TD}>
                    <KindPill kind={c.kind} />
                  </td>
                  <td className={`${TD} text-right`}>
                    <PriceCost kind="charge" item={c} currency={currency} vin={vin} onSaved={onPriceChange} />
                  </td>
                  <td className={`${TD} text-right`}><PlaceButton c={c} open={mapOpen === c.start} onToggle={() => toggleMap(c.start)} /></td>
                </tr>
                {mapOpen === c.start ? (
                  <tr className="border-b border-line bg-surface-2/40 last:border-b-0">
                    <td colSpan={10} className="px-5 pb-4 pt-3">
                      <ChargePlace c={c} />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <Pager list="charges" {...pager} />
    </>
  );
}

/** A small bar showing the battery window a charge or trip covered. */
function SocRange({ from, to }: { from: number; to: number }) {
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  return (
    <div className="flex items-center gap-2.5">
      <div className="relative h-1.5 w-20 rounded-full bg-surface-3">
        <div className="absolute h-1.5 rounded-full" style={{ left: `${lo}%`, width: `${Math.max(2, hi - lo)}%`, background: to >= from ? "var(--series-3)" : "var(--series-1)" }} />
      </div>
      <span className="whitespace-nowrap text-xs text-ink-2">
        {from}% → {to}%
      </span>
    </div>
  );
}

function TripMapCard({ trips, selected, onSelect }: { trips: Trip[]; selected: number | null; onSelect: (start: number) => void }) {
  const { date, fmt, t, time } = useI18n();
  const withGps = trips.filter((x) => x.path.length > 0);
  const trip = withGps.find((x) => x.start === selected) ?? withGps[0] ?? null;
  const directions = (x: Trip) => {
    const a = x.path[0];
    const b = x.path[x.path.length - 1];
    const mid = x.path.slice(1, -1).filter((_, i, arr) => arr.length <= 8 || i % Math.ceil(arr.length / 8) === 0);
    const q = new URLSearchParams({ api: "1", origin: `${a.lat},${a.lon}`, destination: `${b.lat},${b.lon}`, travelmode: "driving" });
    if (mid.length) q.set("waypoints", mid.map((p) => `${p.lat},${p.lon}`).join("|"));
    return `https://www.google.com/maps/dir/?${q}`;
  };
  return (
    <div id="trip-map" className="scroll-mt-20">
      <Card
        title={t("Trip map", "Mapa das viagens")}
        wideAction
        icon={<IconPin size={16} />}
        subtitle={t("Departure, GPS points recorded along the way (about 1 every 5 minutes) and arrival. Between points the track is a straight line. ≈ marks a position taken from a nearby reading with the same odometer.", "Partida, pontos GPS gravados pelo caminho (cerca de 1 a cada 5 minutos) e chegada. Entre pontos o traço é uma linha reta. ≈ marca uma posição tirada de uma leitura vizinha com o mesmo conta-km.")}
        action={
          withGps.length ? (
            <select
              aria-label={t("Choose trip", "Escolher viagem")}
              value={trip?.start ?? ""}
              onChange={(e) => onSelect(Number(e.target.value))}
              className="h-9 w-full rounded-lg bg-surface-1 px-3 text-sm text-ink ring-1 ring-inset ring-line sm:w-auto"
            >
              {withGps.map((x) => (
                <option key={x.start} value={x.start}>
                  {date(x.start, DAY)}, {time(x.start)} · {fmt(x.km, "km")}
                </option>
              ))}
            </select>
          ) : null
        }
      >
        {trip ? (
          <>
            <TripMap points={trip.path} />
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink-2">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-good ring-2 ring-white/70" /> {t("Departure", "Partida")} {trip.approximate ? "≈ " : ""}
                {time(trip.start)}
                {!trip.from ? <span className="text-ink-3">{t("(no position)", "(sem posição)")}</span> : trip.fromApprox ? <span className="text-ink-3">{t("(position ≈, previous reading)", "(posição ≈, leitura anterior)")}</span> : null}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-critical ring-2 ring-white/70" /> {t("Arrival", "Chegada")} {time(trip.end)}
                {!trip.to ? <span className="text-ink-3">{t("(no position)", "(sem posição)")}</span> : trip.toApprox ? <span className="text-ink-3">{t("(position ≈, already parked)", "(posição ≈, já estacionado)")}</span> : null}
              </span>
              <span className="tabular">
                {fmt(trip.km, "km")} · {trip.path.length} {trip.path.length === 1 ? t("GPS point", "ponto GPS") : t("GPS points", "pontos GPS")}
              </span>
              {trip.path.length > 1 ? (
                <MapsButton from="trip" url={directions(trip)} className="ml-auto inline-flex items-center gap-0.5 font-medium text-accent hover:underline pointer-coarse:py-2">
                  {t("Open in Google Maps", "Abrir no Google Maps")} <IconExternal size={11} />
                </MapsButton>
              ) : null}
            </div>
          </>
        ) : (
          <EmptyState icon={<IconPin />} title={t("No trips with GPS yet", "Ainda sem viagens com GPS")}>
            {t("The route appears after a trip with the server running. The position is read during the trip, about once every 5 minutes.", "O trajeto aparece depois de uma viagem com o servidor a correr. A posição é lida durante a viagem, cerca de 1 vez a cada 5 minutos.")}
          </EmptyState>
        )}
      </Card>
    </div>
  );
}

const TRIP_PAGE = 25;

function TripTable({
  trips: all,
  currency,
  onShow,
  admin,
  vin,
  onPriceChange,
}: {
  trips: Trip[];
  currency: string;
  onShow: (start: number) => void;
  /** Shows the readings behind each trip, a diagnostic. */
  admin: boolean;
  vin: string;
  onPriceChange: () => void;
}) {
  const loc = useI18n();
  const { date, fmt, t, time } = loc;
  const { rows: trips, pager } = usePages(all, TRIP_PAGE);
  const [open, setOpen] = useState<Set<number>>(new Set());
  if (!all.length)
    return (
      <EmptyState icon={<IconRoute />} title={t("No trips recorded yet", "Nenhuma viagem registada ainda")}>
        {t("Trips appear here after you drive with the server running.", "As viagens aparecem aqui depois de conduzir com o servidor a correr.")}
      </EmptyState>
    );
  const toggle = (start: number) => {
    if (!open.has(start)) track("trip_data_open");
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(start)) n.delete(start);
      else n.add(start);
      return n;
    });
  };
  const approxTitle = t("Short trip: the battery is measured in steps of 1%, so the value is approximate", "Viagem curta: a bateria é medida em passos de 1 %, por isso o valor é aproximado");
  const km = all.reduce((sum, x) => sum + x.km, 0);
  const expand = (x: Trip) => (
    <button
      onClick={() => toggle(x.start)}
      aria-expanded={open.has(x.start)}
      aria-label={open.has(x.start) ? t("Hide readings", "Esconder leituras") : t("Show readings", "Mostrar leituras")}
      className="grid h-7 w-7 place-items-center rounded-md text-ink-2 ring-1 ring-inset ring-line transition hover:bg-surface-2 hover:text-ink"
    >
      <IconChevron size={14} className={`transition ${open.has(x.start) ? "rotate-180" : ""}`} />
    </button>
  );
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3">
        <span className="tabular text-xs text-ink-2">
          {fmt(all.length, "", 0)} {all.length === 1 ? t("trip", "viagem") : t("trips", "viagens")} · {fmt(km, "km")}
        </span>
      </div>

      <ul className="divide-y divide-line border-t border-line lg:hidden">
        {trips.map((x) => (
          <li key={x.start} className="px-5 py-3.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-medium first-letter:uppercase">{date(x.start, DAY)}</span>
              <span className="tabular whitespace-nowrap text-sm font-semibold">{fmt(x.km, "km")}</span>
            </div>
            <div className="tabular mt-0.5 text-xs text-ink-2">
              {x.approximate ? "≈ " : ""}
              <span title={startTitle(x, loc)}>{time(x.start)}–{time(x.end)}</span>
            </div>
            <div className={FIGURES}>
              <Figure label={t("Consumption", "Consumo")} note={x.kwhPer100 === null ? null : "kWh/100 km"}>
                {x.lowPrecision ? "≈ " : ""}
                {fmt(x.kwhPer100)}
              </Figure>
              <Figure label={t("Avg. speed", "Vel. média")} note={x.avgSpeed === null ? speed(x, loc) : null}>
                {x.avgSpeed === null ? "—" : speed(x, loc)}
              </Figure>
              <CostFigure>
                <PriceCost kind="trip" item={x} currency={currency} vin={vin} onSaved={onPriceChange} />
              </CostFigure>
            </div>
            <div className="mt-2 flex items-center gap-4">
              {x.path.length ? (
                <button onClick={() => onShow(x.start)} className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline pointer-coarse:py-2">
                  <IconPin size={12} /> {t("See on map", "Ver no mapa")}
                </button>
              ) : null}
              {admin ? (
                <button onClick={() => toggle(x.start)} aria-expanded={open.has(x.start)} className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline pointer-coarse:py-2">
                  <IconChevron size={12} className={`transition ${open.has(x.start) ? "rotate-180" : ""}`} />
                  {open.has(x.start) ? t("Hide readings", "Esconder leituras") : t("Readings", "Leituras")} <AdminMark />
                </button>
              ) : null}
            </div>
            {open.has(x.start) ? (
              <div className="mt-3">
                <TripReadings vin={vin} trip={x} />
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto lg:block">
        <table className="tabular w-full text-sm">
          <thead className="border-y border-line bg-surface-2/60 text-xs text-ink-2">
            <tr>
              {admin ? (
                <th className={`${TH} w-10`}>
                  <AdminMark />
                  <span className="sr-only">{t("Readings", "Leituras")}</span>
                </th>
              ) : null}
              <th className={`${TH} text-left`}>{t("Date", "Data")}</th>
              <th className={`${TH} text-left`}>{t("Time", "Horário")}</th>
              <th className={`${TH} text-right`}>{t("Distance", "Distância")}</th>
              <th className={`${TH} text-left`}>{t("Battery", "Bateria")}</th>
              <th className={`${TH} text-right`}>{t("Energy", "Energia")}</th>
              <th className={`${TH} text-right`}>{t("Consumption", "Consumo")}</th>
              <th className={`${TH} text-right`}>{t("Avg. speed", "Vel. média")}</th>
              <th className={`${TH} text-right`}>{t("Cost", "Custo")}</th>
              <th className={`${TH} text-right`}>{t("Route", "Trajeto")}</th>
            </tr>
          </thead>
          <tbody>
            {trips.map((x) => (
              <Fragment key={x.start}>
                <tr className={`border-b border-line transition hover:bg-surface-2/60 ${open.has(x.start) ? "bg-surface-2/40" : ""}`}>
                  {admin ? <td className={TD}>{expand(x)}</td> : null}
                  <td className={`${TD} font-medium first-letter:uppercase`}>{date(x.start, DAY)}</td>
                  <td className={`${TD} text-ink-2`}>
                    {x.approximate ? "≈ " : ""}
                    <span title={startTitle(x, loc)}>{time(x.start)} – {time(x.end)}</span>
                  </td>
                  <td className={`${TD} text-right font-semibold`}>{fmt(x.km, "km")}</td>
                  <td className={TD}>{x.socStart !== null && x.socEnd !== null ? <SocRange from={x.socStart} to={x.socEnd} /> : <span className="text-ink-3">—</span>}</td>
                  <td className={`${TD} text-right`}>{fmt(x.kwh, "kWh")}</td>
                  <td className={`${TD} text-right`} title={x.lowPrecision ? approxTitle : undefined}>
                    {x.lowPrecision ? <span className="text-ink-3">≈ </span> : ""}
                    {fmt(x.kwhPer100)} <span className="text-xs text-ink-3">kWh/100km</span>
                  </td>
                  <td className={`${TD} text-right`}>{speed(x, loc)}</td>
                  <td className={`${TD} text-right`}>
                    <PriceCost kind="trip" item={x} currency={currency} vin={vin} onSaved={onPriceChange} />
                  </td>
                  <td className={`${TD} whitespace-nowrap text-right`}>
                    {x.path.length ? (
                      <button onClick={() => onShow(x.start)} className="inline-flex items-center gap-1 font-medium text-accent hover:underline pointer-coarse:py-2">
                        <IconPin size={12} /> {t("See on map", "Ver no mapa")}
                      </button>
                    ) : (
                      <span className="text-ink-3">—</span>
                    )}
                  </td>
                </tr>
                {open.has(x.start) ? (
                  <tr className="border-b border-line bg-surface-2/40">
                    <td colSpan={10} className="px-5 pb-4 pt-1">
                      <TripReadings vin={vin} trip={x} />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      <Pager list="trips" {...pager} />
    </>
  );
}

const SRC_LABEL: Record<string, Pair> = { poll: pair("Check", "Consulta"), mqtt: pair("BYD notice", "Aviso BYD"), manual: pair("Refresh", "Atualizar") };

/** The readings behind one trip, with BYD's raw replies: a diagnostic, only for the administrator. Loaded when opened. */
function TripReadings({ vin, trip }: { vin: string; trip: Trip }) {
  const { fmt, say, t, time } = useI18n();
  const [data, setData] = useState<Snapshot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rawOpen, setRawOpen] = useState<Set<number>>(new Set());
  const [allJson, setAllJson] = useState(false);
  useEffect(() => {
    let off = false;
    fetch(`/api/history/${encodeURIComponent(vin)}/readings?from=${trip.start}&to=${trip.end}`)
      .then((r) => r.json())
      .then((j: { readings?: Snapshot[]; error?: string }) => {
        if (off) return;
        if (j.error) setError(j.error);
        else setData(j.readings ?? []);
      })
      .catch((e: Error) => !off && setError(problem(e)));
    return () => {
      off = true;
    };
  }, [vin, trip.start, trip.end]);

  if (error) return <Notice tone="critical">{t("The readings couldn't be loaded:", "Não foi possível carregar as leituras:")} {say(error)}</Notice>;
  if (!data) return <Skeleton className="h-24 w-full" />;
  if (!data.length) return <p className="text-xs text-ink-2">{t("No readings stored for this trip.", "Sem leituras guardadas para esta viagem.")}</p>;
  const toggleRaw = (at: number) =>
    setRawOpen((o) => {
      const n = new Set(o);
      if (n.has(at)) n.delete(at);
      else n.add(at);
      return n;
    });
  const json = JSON.stringify(
    data.map((r) => ({ t: new Date(r.t).toISOString(), byd: r.raw ?? null })),
    null,
    2,
  );
  const place = (p: { lat: number; lon: number } | null, approx: boolean | undefined, note: string) =>
    p ? (
      <>
        <span className="private-text font-mono text-[11px] text-ink-2">
          {p.lat.toFixed(5)}, {p.lon.toFixed(5)}
        </span>
        {approx ? <span className="text-ink-3"> ≈ {note}</span> : null}
      </>
    ) : (
      <span className="text-ink-3">{t("no position stored", "sem posição guardada")}</span>
    );
  return (
    <div className="rounded-xl border border-line bg-surface-1">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <span className="text-xs font-semibold text-ink">
          {data.length === 1 ? t("1 reading of this trip", "1 leitura desta viagem") : t(`${data.length} readings of this trip`, `${data.length} leituras desta viagem`)}
        </span>
          <div className="flex items-center gap-3 text-xs">
            <AdminMark />
            <button
              onClick={() => {
                if (!allJson) track("trip_json_open");
                setAllJson(!allJson);
              }}
              className="font-semibold text-accent hover:underline pointer-coarse:py-2">
              {allJson ? t("See as a table", "Ver como tabela") : t("See all as JSON", "Ver tudo em JSON")}
            </button>
            <button
              onClick={() => {
                track("trip_json_copy");
                void navigator.clipboard?.writeText(json);
              }}
              className="font-semibold text-accent hover:underline pointer-coarse:py-2">
              {t("Copy JSON", "Copiar JSON")}
            </button>
          </div>
      </div>
      <dl className="grid gap-1 border-b border-line px-4 py-2.5 text-xs sm:grid-cols-2">
        <div className="flex flex-wrap items-center gap-x-2">
          <dt className="inline-flex items-center gap-1.5 font-medium text-ink">
            <span className="h-2 w-2 rounded-full bg-good" /> {t("Start", "Origem")}
          </dt>
          <dd>{place(trip.from, trip.fromApprox, t("previous reading, same odometer", "leitura anterior, mesmo conta-km"))}</dd>
        </div>
        <div className="flex flex-wrap items-center gap-x-2">
          <dt className="inline-flex items-center gap-1.5 font-medium text-ink">
            <span className="h-2 w-2 rounded-full bg-critical" /> {t("Destination", "Destino")}
          </dt>
          <dd>{place(trip.to, trip.toApprox, t("next reading, already parked", "leitura seguinte, já estacionado"))}</dd>
        </div>
      </dl>
      {allJson ? (
        <pre className="scroll-thin max-h-96 overflow-auto px-4 py-3 font-mono text-[11px] leading-relaxed text-ink-2">{json}</pre>
      ) : (
        <ul className="divide-y divide-line">
          {data.map((r) => (
            <li key={r.t} className="px-4 py-2">
              <div className="tabular flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                <span className="w-12 font-medium text-ink">{time(r.t)}</span>
                <span className="w-20 text-ink-2">{SRC_LABEL[r.src] ? t(SRC_LABEL[r.src]) : r.src}</span>
                <span className="text-ink-2">
                  {fmt(r.soc, "%", 0)} · {fmt(r.odoKm, "km")} · {fmt(r.speed, "km/h", 0)}
                </span>
                <span className="font-mono text-[11px] text-ink-3">{r.lat != null && r.lon != null ? `${r.lat.toFixed(4)}, ${r.lon.toFixed(4)}` : t("no GPS", "sem GPS")}</span>
                {r.raw ? (
                  <button onClick={() => toggleRaw(r.t)} aria-expanded={rawOpen.has(r.t)} className="ml-auto inline-flex items-center gap-1 font-semibold text-accent hover:underline pointer-coarse:py-2">
                    <IconChevron size={12} className={`transition ${rawOpen.has(r.t) ? "rotate-180" : ""}`} /> {t("BYD's JSON", "JSON da BYD")} <AdminMark />
                  </button>
                ) : (
                  <span className="ml-auto text-ink-3">{t("no reply stored", "sem resposta guardada")}</span>
                )}
              </div>
              {rawOpen.has(r.t) && r.raw ? (
                <pre className="scroll-thin mt-2 max-h-80 overflow-auto rounded-lg bg-surface-2 p-3 font-mono text-[11px] leading-relaxed text-ink-2">
                  {JSON.stringify(r.raw, null, 2)}
                </pre>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {data.some((r) => !r.raw) ? (
        <p className="border-t border-line px-4 py-2 text-[11px] text-ink-3">
          {t("BYD's full reply is stored with every reading from now on. Older readings only have it when it was kept in the event log.", "A resposta completa da BYD é guardada em cada leitura a partir de agora. Leituras mais antigas só a têm quando ficou no registo de eventos.")}
        </p>
      ) : null}
    </div>
  );
}

const NO_SPEED =
  pair("No average speed: no reading caught the car moving, so the real departure time isn't known.", "Sem velocidade média: nenhuma leitura apanhou o carro em andamento, por isso a hora real de partida não é conhecida.");

function speed(trip: Trip, { t, fmt }: I18n) {
  if (trip.avgSpeed !== null) return fmt(trip.avgSpeed, "km/h", 0);
  return (
    <span className="text-[11px] text-ink-3 lg:text-xs" title={t(NO_SPEED)}>
      {t("no readings while moving", "sem leituras em andamento")}
    </span>
  );
}

function startTitle(trip: Trip, { t, time }: I18n): string | undefined {
  if (trip.startAfter === undefined) return undefined;
  return t(`Left between ${time(trip.startAfter)} and ${time(trip.end)}: the departure time shown is an estimate.`, `Partiu entre as ${time(trip.startAfter)} e as ${time(trip.end)}: a hora de partida mostrada é uma estimativa.`);
}

/** Price shown with the language's decimal separator, without currency: what the person types back. */
function priceText(v: number, { locale }: I18n): string {
  return v.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

/**
 * The cost of a trip or charge, with the price it used: its own (set here) or the default from Definições. A click
 * opens a small editor to set, change or clear its price. 0 is a real price (free charging); empty means default.
 */
function PriceCost({ kind, item, currency, vin, onSaved }: { kind: "trip" | "charge"; item: Trip | ChargeSession; currency: string; vin: string; onSaved: () => void }) {
  const loc = useI18n();
  const { money, say, t } = loc;
  const trip = kind === "trip";
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unit = `${money(item.priceKwh, currency)}/kWh`;
  if (!item.key) return <span>{money(item.cost, currency)}</span>;

  const save = (price: string | null) => {
    const action = price === null || price.trim() === "" ? "default" : "set";
    setBusy(true);
    setError(null);
    fetch(`/api/history/${encodeURIComponent(vin)}/${kind}-price`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: item.key, price }),
    })
      .then((r) => r.json())
      .then((j: { error?: string }) => {
        if (j.error) throw new Error(j.error);
        track("price_save", { item: kind, action, result: "success" });
        setEditing(false);
        onSaved();
      })
      .catch((e: Error) => {
        track("price_save", { item: kind, action, result: "error" });
        setError(problem(e));
      })
      .finally(() => setBusy(false));
  };

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => {
          setValue(item.ownPrice && item.priceKwh !== null ? priceText(item.priceKwh, loc) : "");
          setError(null);
          setEditing(true);
        }}
        className="inline-flex flex-col items-end text-right hover:underline pointer-coarse:py-1"
        title={trip ? t("Change the kWh price of this trip", "Mudar o preço do kWh desta viagem") : t("Change the kWh price of this charge", "Mudar o preço do kWh desta carga")}
      >
        <span className="font-medium text-ink">{money(item.cost, currency)}</span>
        <span className="text-[11px] text-ink-3">
          {item.priceKwh === null ? t("no price · set", "sem preço · definir") : item.ownPrice ? trip ? t(`${unit} · this trip`, `${unit} · desta viagem`) : t(`${unit} · this charge`, `${unit} · desta carga`) : t(`${unit} · default`, `${unit} · padrão`)}
        </span>
      </button>
    );
  }
  return (
    <form
      className="inline-flex flex-col items-end gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        save(value);
      }}
    >
      <label className="flex items-center gap-1 text-xs text-ink-2">
        <span className="sr-only">{trip ? t("kWh price of this trip", "Preço do kWh desta viagem") : t("kWh price of this charge", "Preço do kWh desta carga")}</span>
        <input
          autoFocus
          inputMode="decimal"
          autoComplete="off"
          value={cleanNumber(value, 4, loc.decimal)}
          onChange={(e) => setValue(cleanNumber(e.target.value, 4, loc.decimal))}
          placeholder={item.priceKwh !== null && !item.ownPrice ? priceText(item.priceKwh, loc) : t("0.15", "0,15")}
          className="w-20 rounded-md border border-line bg-surface-1 px-2 py-1 text-right text-sm text-ink pointer-coarse:py-2"
          aria-invalid={error ? true : undefined}
        />
        <span>{currency === "EUR" ? "€" : currency}/kWh</span>
      </label>
      <div className="flex items-center gap-2 text-xs">
        <button type="submit" disabled={busy} className="font-semibold text-accent hover:underline disabled:opacity-50 pointer-coarse:py-2">
          {t("Save", "Guardar")}
        </button>
        {item.ownPrice ? (
          <button type="button" disabled={busy} onClick={() => save(null)} className="text-ink-2 hover:underline disabled:opacity-50 pointer-coarse:py-2">
            {t("Use the default", "Usar o padrão")}
          </button>
        ) : null}
        <button type="button" disabled={busy} onClick={() => setEditing(false)} className="text-ink-3 hover:underline pointer-coarse:py-2">
          {t("Cancel", "Cancelar")}
        </button>
      </div>
      {error ? <span className="max-w-48 text-[11px] text-critical">{say(error)}</span> : null}
    </form>
  );
}
