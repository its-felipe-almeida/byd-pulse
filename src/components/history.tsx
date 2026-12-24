"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";
import { track } from "@/lib/analytics/track";
import type { Json } from "@/lib/byd/types";
import type { ChargeSession, HistoryReport, PeriodStats, Snapshot, Trip } from "@/lib/history/types";
import { breakdownLabel, monthLabel, periodLabel, weekLabel, type BreakdownKind } from "@/lib/history/period";
import { fmt, fmtDate } from "@/lib/format";
import { cleanNumber } from "./number-input";
import { DailyChart, SocChart, type DailyMetric } from "./charts";
import { IconBattery, IconBolt, IconChart, IconEuro, IconExternal, IconChevron, IconLeaf, IconPin, IconPlug, IconRoute } from "./icons";
import { MapsButton } from "./maps-button";
import { TripMap } from "./trip-map";
import { Card, EmptyState, Notice, Pill, Segmented, Skeleton, SkeletonCard, useTick } from "./ui";
import { AppHeader, Footer, VehicleSelect } from "./nav";
import { LiveEvents, useLive } from "./live";


function money(v: number | null, currency: string): string {
  if (v === null) return "—";
  return new Intl.NumberFormat("pt-PT", { style: "currency", currency }).format(v);
}

function duration(ms: number): string {
  const m = Math.round(ms / 60_000);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
}

function time(t: number): string {
  return new Date(t).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" });
}

function day(t: number): string {
  return new Date(t).toLocaleDateString("pt-PT", { weekday: "short", day: "2-digit", month: "short" });
}

function mapLink(p: { lat: number; lon: number } | null, label: string) {
  if (!p) return <span className="text-ink-3">—</span>;
  return (
    <MapsButton
      from="charge"
      url={`https://www.google.com/maps?q=${p.lat},${p.lon}`}
      className="inline-flex items-center gap-0.5 font-medium text-accent hover:underline pointer-coarse:py-2"
    >
      {label}
      <IconExternal size={11} />
    </MapsButton>
  );
}

export function History() {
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
        setError(e.message);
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
          setError(e.message);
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
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Histórico</h1>
            <p className="mt-1.5 text-sm text-ink-2">Cargas, viagens e consumo registados por este painel</p>
          </div>
        </div>

        {offline && !error ? (
          <div className="mb-4">
            <Notice tone="warning">
              <span className="font-medium">Sem ligação à BYD neste momento.</span>{" "}
              <span className="text-ink-2">O histórico abaixo vem dos dados guardados pelo painel. {offline}</span>
            </Notice>
          </div>
        ) : null}
        {error ? (
          <Notice tone="critical">
            <span className="font-medium">Não foi possível carregar o histórico.</span> <span className="text-ink-2">{error}</span>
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
  const c = r.collector;
  const travelling = c.next.state === "travel";
  const mqtt = c.mqtt === "connected" ? "ligadas" : c.mqtt === "connecting" ? "a ligar…" : c.mqtt === "error" ? "indisponíveis" : "desligadas";
  return (
    <div className="glass animate-in relative flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl px-4 py-3 text-sm">
      <span className="flex items-center gap-2 font-medium">
        <span className="relative flex h-2.5 w-2.5">
          {c.running ? <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-good opacity-60" /> : null}
          <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${c.running ? "bg-good" : travelling ? "bg-warning" : "bg-critical"}`} />
        </span>
        {c.running ? "A gravar" : travelling ? "Modo Viagem ligado" : "Coletor parado"}
      </span>
      <Meta label="Notificações em tempo real" value={mqtt} />
      <Meta
        label="Consulta ao carro"
        value={`${travelling ? "só com Atualizar" : c.pollMinutes > 0 ? `a cada ${c.pollMinutes} min` : "desligada"}${c.lastPoll ? `, última às ${time(c.lastPoll)}` : ""}`}
      />
      <Meta label="Leituras" value={`${fmt(r.snapshots, "", 0)}${r.since ? ` desde ${fmtDate(r.since)}` : ""}`} />
      {c.lastError ? <span className="text-serious">{c.lastError}</span> : null}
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
  const cur = r.currency;
  const empty = !r.periods.months.length;
  const none = !empty && !r.trips.length && !r.charges.length;
  const label = periodLabel(r.period);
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
          <span className="font-medium">Sem viagens nem cargas em {r.period.kind === "week" ? "esta semana" : "este mês"}.</span>
        </Notice>
      ) : null}

      {empty ? (
        <Card>
          <EmptyState icon={<IconChart />} title="Ainda sem histórico">
            A nuvem da BYD não guarda histórico de cargas nem de viagens, por isso o painel constrói o seu a partir de agora. Deixe o servidor a correr: cada carga e
            cada viagem passam a aparecer aqui. Cargas e viagens anteriores não podem ser recuperadas.
          </EmptyState>
        </Card>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
        <Kpi icon={<IconRoute size={14} />} label="Distância" value={fmt(r.totals.km, "km")} hint={`${r.totals.trips} viagens`} />
        <Kpi icon={<IconBattery size={14} />} label="Energia gasta" value={fmt(r.totals.kwhUsed, "kWh")} />
        <Kpi icon={<IconLeaf size={14} />} label="Consumo médio" value={fmt(r.totals.kwhPer100)} hint="kWh/100 km" />
        <Kpi icon={<IconPlug size={14} />} label="Energia carregada" value={fmt(r.totals.kwhCharged, "kWh")} hint={`${r.totals.charges} cargas`} />
        <Kpi
          icon={<IconEuro size={14} />}
          label="Custo das viagens"
          value={money(r.totals.cost, cur)}
          hint={r.pricePerKwh !== null ? `Padrão ${money(r.pricePerKwh, cur)}/kWh` : "Preço padrão em Definições"}
        />
        <Kpi
          icon={<IconEuro size={14} />}
          label="Custo por 100 km"
          value={money(r.totals.costPer100, cur)}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card
          title={metric === "km" ? "Quilómetros por dia" : "Energia gasta por dia"}
          icon={<IconChart size={16} />}
          subtitle={r.period.kind === "all" ? "Últimos 30 dias" : label}
          className="lg:col-span-2"
          action={
            <Segmented
              label="Métrica"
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
        <Card title={r.breakdown.kind === "month" ? "Por mês" : r.breakdown.kind === "week" ? "Por semana" : "Por dia"} icon={<IconChart size={16} />}>
          <BreakdownTable rows={r.breakdown.rows} kind={r.breakdown.kind} currency={cur} />
        </Card>
      </div>

      {r.socSeries.length > 1 ? (
        <Card title="Nível da bateria" icon={<IconBattery size={16} />} subtitle={`${r.period.kind === "all" ? "Últimos 14 dias" : label}, a partir das leituras gravadas`}>
          <div className="mt-6">
            <SocChart series={r.socSeries} />
          </div>
        </Card>
      ) : null}

      <Card
        title="Cargas"
        icon={<IconBolt size={16} />}
        subtitle={`kWh estimados pela variação da bateria (capacidade ${fmt(r.capacityKwh, "kWh")}${r.capacitySource === "default" ? ", valor padrão: defina BYD_BATTERY_KWH" : ""})`}
        padded={false}
      >
        <ChargeTable charges={r.charges} currency={cur} vin={r.vin} onPriceChange={onReload} />
      </Card>

      {r.trips.length ? <TripMapCard trips={r.trips} selected={mapTrip} onSelect={setMapTrip} /> : null}

      <Card title="Viagens" icon={<IconRoute size={16} />} subtitle="Consumo calculado pela variação da bateria entre a partida e a chegada" padded={false}>
        <TripTable key={r.period.id} trips={r.trips} currency={cur} onShow={showOnMap} vin={r.vin} onPriceChange={onReload} />
      </Card>
    </div>
  );
}

function BreakdownTable({ rows, kind, currency }: { rows: PeriodStats[]; kind: BreakdownKind; currency: string }) {
  if (!rows.length) return <EmptyState icon={<IconChart />} title="Sem dados neste período" />;
  return (
    <table className="tabular w-full text-sm">
      <thead className="text-xs text-ink-3">
        <tr>
          <th className="pb-2 text-left font-medium">{kind === "month" ? "Mês" : kind === "week" ? "Semana" : "Dia"}</th>
          <th className="pb-2 text-right font-medium">km</th>
          <th className="pb-2 text-right font-medium">kWh/100</th>
          <th className="pb-2 text-right font-medium">Carregado</th>
          <th className="pb-2 text-right font-medium">Custo</th>
        </tr>
      </thead>
      <tbody>
        {[...rows].reverse().map((m) => (
          <tr key={m.key} className="border-t border-line">
            <td className="py-2.5 font-medium">{breakdownLabel(kind, m.key)}</td>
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
        label="Período"
        value={kind}
        onChange={pick}
        options={[
          { value: "all", label: "Tudo" },
          { value: "month", label: "Mês" },
          { value: "week", label: "Semana" },
        ]}
      />
      {kind === "all" ? (
        <span className="text-sm text-ink-2">Todo o histórico · gráfico diário dos últimos 30 dias</span>
      ) : (
        <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
          <button className={nav} onClick={() => older && onChange(older)} disabled={!older} aria-label={kind === "month" ? "Mês anterior" : "Semana anterior"}>
            <IconChevron size={16} className="rotate-90" />
          </button>
          <select
            aria-label={kind === "month" ? "Escolher mês" : "Escolher semana"}
            value={r.period.id}
            onChange={(e) => onChange(e.target.value)}
            className="h-9 min-w-0 flex-1 rounded-lg bg-surface-1 px-3 text-sm text-ink ring-1 ring-inset ring-line sm:w-64 sm:flex-none"
          >
            {list.map((id) => (
              <option key={id} value={id}>
                {kind === "month" ? monthLabel(id.slice(2)) : weekLabel(id.slice(2))}
              </option>
            ))}
          </select>
          <button className={nav} onClick={() => newer && onChange(newer)} disabled={!newer} aria-label={kind === "month" ? "Mês seguinte" : "Semana seguinte"}>
            <IconChevron size={16} className="-rotate-90" />
          </button>
        </div>
      )}
      {loading ? <span className="text-xs text-ink-3">A carregar…</span> : null}
    </div>
  );
}

const TH = "px-3 py-2.5 font-medium first:pl-5 last:pr-5";
const TD = "px-3 py-3 first:pl-5 last:pr-5";

function ShowMore({ total, shown, open, onToggle, noun }: { total: number; shown: number; open: boolean; onToggle: () => void; noun: string }) {
  if (total <= shown && !open) return null;
  return (
    <div className="border-t border-line px-5 py-3">
      <button className="text-sm font-semibold text-accent hover:underline pointer-coarse:py-2" onClick={onToggle}>
        {open ? "Mostrar menos" : `Mostrar todas as ${total} ${noun}`}
      </button>
    </div>
  );
}

function KindPill({ kind }: { kind: "AC" | "DC" | null }) {
  if (!kind) return <span className="text-ink-3">—</span>;
  return kind === "DC" ? (
    <Pill tone="accent" icon={<IconBolt size={12} />}>
      DC rápido
    </Pill>
  ) : (
    <Pill tone="neutral" icon={<IconPlug size={12} />}>
      AC
    </Pill>
  );
}

/** Range the charge added, as the car showed it. ≈ marks the ones worked out from the battery %. */
function KmAdded({ c }: { c: ChargeSession }) {
  if (c.kmAdded === null) return <span className="text-ink-3">—</span>;
  return (
    <span
      title={
        c.kmEstimated
          ? "Estimativa pela percentagem carregada: o carro não indicou a autonomia no início e no fim desta carga"
          : "Autonomia indicada pelo carro no fim da carga menos a do início"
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
  return (
    <div className="col-span-2 flex items-start justify-between gap-3 min-[390px]:col-span-1 min-[390px]:block min-[390px]:text-right has-[form]:col-span-full has-[form]:flex has-[form]:text-left">
      <div className="text-[11px] text-ink-3">Custo</div>
      <div className="min-[390px]:mt-0.5">{children}</div>
    </div>
  );
}

const FIGURES = "tabular mt-3 grid grid-cols-2 gap-x-2 gap-y-2.5 text-[13px] min-[390px]:grid-cols-[5.5rem_1fr_auto] sm:grid-cols-3";

function ChargeTable({ charges: all, currency, vin, onPriceChange }: { charges: ChargeSession[]; currency: string; vin: string; onPriceChange: () => void }) {
  const [showAll, setShowAll] = useState(false);
  if (!all.length)
    return (
      <EmptyState icon={<IconBolt />} title="Nenhuma carga registada ainda">
        As cargas aparecem aqui assim que o carro começar a carregar com o servidor a correr.
      </EmptyState>
    );
  const charges = showAll ? all : all.slice(0, 8);
  return (
    <>
      {/* Mobile: cards */}
      <ul className="divide-y divide-line border-t border-line lg:hidden">
        {charges.map((c) => (
          <li key={c.start} className="px-5 py-3.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-medium first-letter:uppercase">{day(c.start)}</span>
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
              <Figure label="Bateria">
                {c.socStart}% → {c.socEnd}%
              </Figure>
              <Figure label="Potência" note={c.kind === "DC" ? "DC rápido" : c.kind}>
                {fmt(c.maxPowerKw ?? c.avgPowerKw, "kW")}
              </Figure>
              <CostFigure>
                <PriceCost kind="charge" item={c} currency={currency} vin={vin} onSaved={onPriceChange} />
              </CostFigure>
            </div>
          </li>
        ))}
      </ul>
      {/* Desktop: table */}
      <div className="hidden overflow-x-auto lg:block">
        <table className="tabular w-full text-sm">
          <thead className="border-y border-line bg-surface-2/60 text-xs text-ink-2">
            <tr>
              <th className={`${TH} text-left`}>Data</th>
              <th className={`${TH} text-left`}>Horário</th>
              <th className={`${TH} text-right`}>Duração</th>
              <th className={`${TH} text-left`}>Bateria</th>
              <th className={`${TH} text-right`}>Energia</th>
              <th className={`${TH} text-right`}>Km adicionados</th>
              <th className={`${TH} text-right`}>Potência</th>
              <th className={`${TH} text-left`}>Tipo</th>
              <th className={`${TH} text-right`}>Custo</th>
              <th className={`${TH} text-right`}>Local</th>
            </tr>
          </thead>
          <tbody>
            {charges.map((c) => (
              <tr key={c.start} className="border-b border-line transition last:border-b-0 hover:bg-surface-2/60">
                <td className={`${TD} font-medium first-letter:uppercase`}>{day(c.start)}</td>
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
                <td className={`${TD} text-right`}>{mapLink(c.lat !== null && c.lon !== null ? { lat: c.lat, lon: c.lon } : null, "Mapa")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ShowMore total={all.length} shown={8} open={showAll} onToggle={() => setShowAll((v) => !v)} noun="cargas" />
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
  const withGps = trips.filter((t) => t.path.length > 0);
  const trip = withGps.find((t) => t.start === selected) ?? withGps[0] ?? null;
  const directions = (t: Trip) => {
    const a = t.path[0];
    const b = t.path[t.path.length - 1];
    const mid = t.path.slice(1, -1).filter((_, i, arr) => arr.length <= 8 || i % Math.ceil(arr.length / 8) === 0);
    const q = new URLSearchParams({ api: "1", origin: `${a.lat},${a.lon}`, destination: `${b.lat},${b.lon}`, travelmode: "driving" });
    if (mid.length) q.set("waypoints", mid.map((p) => `${p.lat},${p.lon}`).join("|"));
    return `https://www.google.com/maps/dir/?${q}`;
  };
  return (
    <div id="trip-map" className="scroll-mt-20">
      <Card
        title="Mapa das viagens"
        wideAction
        icon={<IconPin size={16} />}
        subtitle="Partida, pontos GPS gravados pelo caminho (cerca de 1 a cada 5 minutos) e chegada. Entre pontos o traço é uma linha reta. ≈ marca uma posição tirada de uma leitura vizinha com o mesmo conta-km."
        action={
          withGps.length ? (
            <select
              aria-label="Escolher viagem"
              value={trip?.start ?? ""}
              onChange={(e) => onSelect(Number(e.target.value))}
              className="h-9 w-full rounded-lg bg-surface-1 px-3 text-sm text-ink ring-1 ring-inset ring-line sm:w-auto"
            >
              {withGps.map((t) => (
                <option key={t.start} value={t.start}>
                  {day(t.start)}, {time(t.start)} · {fmt(t.km, "km")}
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
                <span className="h-2.5 w-2.5 rounded-full bg-good ring-2 ring-white/70" /> Partida {trip.approximate ? "≈ " : ""}
                {time(trip.start)}
                {!trip.from ? <span className="text-ink-3">(sem posição)</span> : trip.fromApprox ? <span className="text-ink-3">(posição ≈, leitura anterior)</span> : null}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-critical ring-2 ring-white/70" /> Chegada {time(trip.end)}
                {!trip.to ? <span className="text-ink-3">(sem posição)</span> : trip.toApprox ? <span className="text-ink-3">(posição ≈, já estacionado)</span> : null}
              </span>
              <span className="tabular">
                {fmt(trip.km, "km")} · {trip.path.length} {trip.path.length === 1 ? "ponto GPS" : "pontos GPS"}
              </span>
              {trip.path.length > 1 ? (
                <MapsButton from="trip" url={directions(trip)} className="ml-auto inline-flex items-center gap-0.5 font-medium text-accent hover:underline pointer-coarse:py-2">
                  Abrir no Google Maps <IconExternal size={11} />
                </MapsButton>
              ) : null}
            </div>
          </>
        ) : (
          <EmptyState icon={<IconPin />} title="Ainda sem viagens com GPS">
            O trajeto aparece depois de uma viagem com o servidor a correr. A posição é lida durante a viagem, cerca de 1 vez a cada 5 minutos.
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
  vin,
  onPriceChange,
}: {
  trips: Trip[];
  currency: string;
  onShow: (start: number) => void;
  vin: string;
  onPriceChange: () => void;
}) {
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<Set<number>>(new Set());
  const filtered = all;
  if (!all.length)
    return (
      <EmptyState icon={<IconRoute />} title="Nenhuma viagem registada ainda">
        As viagens aparecem aqui depois de conduzir com o servidor a correr.
      </EmptyState>
    );
  const pages = Math.max(1, Math.ceil(filtered.length / TRIP_PAGE));
  const current = Math.min(page, pages - 1);
  const trips = filtered.slice(current * TRIP_PAGE, (current + 1) * TRIP_PAGE);
  const toggle = (start: number) => {
    if (!open.has(start)) track("trip_data_open");
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(start)) n.delete(start);
      else n.add(start);
      return n;
    });
  };
  const approxTitle = "Viagem curta: a bateria é medida em passos de 1 %, por isso o valor é aproximado";
  const km = filtered.reduce((sum, t) => sum + t.km, 0);
  const expand = (t: Trip) => (
    <button
      onClick={() => toggle(t.start)}
      aria-expanded={open.has(t.start)}
      aria-label={open.has(t.start) ? "Esconder dados da BYD" : "Mostrar dados da BYD"}
      className="grid h-7 w-7 place-items-center rounded-md text-ink-2 ring-1 ring-inset ring-line transition hover:bg-surface-2 hover:text-ink"
    >
      <IconChevron size={14} className={`transition ${open.has(t.start) ? "rotate-180" : ""}`} />
    </button>
  );
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3">
        <span className="tabular text-xs text-ink-2">
          {fmt(filtered.length, "", 0)} {filtered.length === 1 ? "viagem" : "viagens"} · {fmt(km, "km")}
        </span>
      </div>

      <ul className="divide-y divide-line border-t border-line lg:hidden">
        {trips.map((t) => (
          <li key={t.start} className="px-5 py-3.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-medium first-letter:uppercase">{day(t.start)}</span>
              <span className="tabular whitespace-nowrap text-sm font-semibold">{fmt(t.km, "km")}</span>
            </div>
            <div className="tabular mt-0.5 text-xs text-ink-2">
              {t.approximate ? "≈ " : ""}
              <span title={startTitle(t)}>{time(t.start)}–{time(t.end)}</span>
            </div>
            <div className={FIGURES}>
              <Figure label="Consumo" note={t.kwhPer100 === null ? null : "kWh/100 km"}>
                {t.lowPrecision ? "≈ " : ""}
                {fmt(t.kwhPer100)}
              </Figure>
              <Figure label="Vel. média" note={t.avgSpeed === null ? speed(t) : null}>
                {t.avgSpeed === null ? "—" : speed(t)}
              </Figure>
              <CostFigure>
                <PriceCost kind="trip" item={t} currency={currency} vin={vin} onSaved={onPriceChange} />
              </CostFigure>
            </div>
            <div className="mt-2 flex items-center gap-4">
              {t.path.length ? (
                <button onClick={() => onShow(t.start)} className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline pointer-coarse:py-2">
                  <IconPin size={12} /> Ver no mapa
                </button>
              ) : null}
              <button onClick={() => toggle(t.start)} aria-expanded={open.has(t.start)} className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline pointer-coarse:py-2">
                <IconChevron size={12} className={`transition ${open.has(t.start) ? "rotate-180" : ""}`} />
                {open.has(t.start) ? "Esconder dados da BYD" : "Dados da BYD"}
              </button>
            </div>
            {open.has(t.start) ? (
              <div className="mt-3">
                <TripReadings vin={vin} trip={t} />
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto lg:block">
        <table className="tabular w-full text-sm">
          <thead className="border-y border-line bg-surface-2/60 text-xs text-ink-2">
            <tr>
              <th className={`${TH} w-10`}>
                <span className="sr-only">Dados da BYD</span>
              </th>
              <th className={`${TH} text-left`}>Data</th>
              <th className={`${TH} text-left`}>Horário</th>
              <th className={`${TH} text-right`}>Distância</th>
              <th className={`${TH} text-left`}>Bateria</th>
              <th className={`${TH} text-right`}>Energia</th>
              <th className={`${TH} text-right`}>Consumo</th>
              <th className={`${TH} text-right`}>Vel. média</th>
              <th className={`${TH} text-right`}>Custo</th>
              <th className={`${TH} text-right`}>Trajeto</th>
            </tr>
          </thead>
          <tbody>
            {trips.map((t) => (
              <Fragment key={t.start}>
                <tr className={`border-b border-line transition hover:bg-surface-2/60 ${open.has(t.start) ? "bg-surface-2/40" : ""}`}>
                  <td className={TD}>{expand(t)}</td>
                  <td className={`${TD} font-medium first-letter:uppercase`}>{day(t.start)}</td>
                  <td className={`${TD} text-ink-2`}>
                    {t.approximate ? "≈ " : ""}
                    <span title={startTitle(t)}>{time(t.start)} – {time(t.end)}</span>
                  </td>
                  <td className={`${TD} text-right font-semibold`}>{fmt(t.km, "km")}</td>
                  <td className={TD}>{t.socStart !== null && t.socEnd !== null ? <SocRange from={t.socStart} to={t.socEnd} /> : <span className="text-ink-3">—</span>}</td>
                  <td className={`${TD} text-right`}>{fmt(t.kwh, "kWh")}</td>
                  <td className={`${TD} text-right`} title={t.lowPrecision ? approxTitle : undefined}>
                    {t.lowPrecision ? <span className="text-ink-3">≈ </span> : ""}
                    {fmt(t.kwhPer100)} <span className="text-xs text-ink-3">kWh/100km</span>
                  </td>
                  <td className={`${TD} text-right`}>{speed(t)}</td>
                  <td className={`${TD} text-right`}>
                    <PriceCost kind="trip" item={t} currency={currency} vin={vin} onSaved={onPriceChange} />
                  </td>
                  <td className={`${TD} whitespace-nowrap text-right`}>
                    {t.path.length ? (
                      <button onClick={() => onShow(t.start)} className="inline-flex items-center gap-1 font-medium text-accent hover:underline pointer-coarse:py-2">
                        <IconPin size={12} /> Ver no mapa
                      </button>
                    ) : (
                      <span className="text-ink-3">—</span>
                    )}
                  </td>
                </tr>
                {open.has(t.start) ? (
                  <tr className="border-b border-line bg-surface-2/40">
                    <td colSpan={10} className="px-5 pb-4 pt-1">
                      <TripReadings vin={vin} trip={t} />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      {pages > 1 ? (
        <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 text-sm">
          <span className="tabular text-xs text-ink-2">
            {current * TRIP_PAGE + 1}–{Math.min(filtered.length, (current + 1) * TRIP_PAGE)} de {fmt(filtered.length, "", 0)}
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage(current - 1)}
              disabled={current === 0}
              className="h-9 rounded-lg px-3 font-medium text-ink-2 ring-1 ring-inset ring-line transition hover:bg-surface-2 hover:text-ink disabled:opacity-40"
            >
              ← Anterior
            </button>
            <span className="tabular hidden text-xs text-ink-2 sm:inline">
              Página {current + 1} de {pages}
            </span>
            <button
              onClick={() => {
                track("list_more", { list: "trips" });
                setPage(current + 1);
              }}
              disabled={current >= pages - 1}
              className="h-9 rounded-lg px-3 font-medium text-ink-2 ring-1 ring-inset ring-line transition hover:bg-surface-2 hover:text-ink disabled:opacity-40"
            >
              Seguinte →
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}

const SRC_LABEL: Record<string, string> = { poll: "Consulta", mqtt: "Aviso BYD", manual: "Atualizar" };

/** The readings behind one trip, each with BYD's raw reply. Loaded when opened. */
function TripReadings({ vin, trip }: { vin: string; trip: Trip }) {
  const [data, setData] = useState<{ readings: Snapshot[]; fromLog: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rawOpen, setRawOpen] = useState<Set<number>>(new Set());
  const [allJson, setAllJson] = useState(false);
  useEffect(() => {
    let off = false;
    fetch(`/api/history/${encodeURIComponent(vin)}/readings?from=${trip.start}&to=${trip.end}`)
      .then((r) => r.json())
      .then((j: { readings?: Snapshot[]; fromLog?: number; error?: string }) => {
        if (off) return;
        if (j.error) setError(j.error);
        else setData({ readings: j.readings ?? [], fromLog: j.fromLog ?? 0 });
      })
      .catch((e: Error) => !off && setError(e.message));
    return () => {
      off = true;
    };
  }, [vin, trip.start, trip.end]);

  if (error) return <Notice tone="critical">Não foi possível carregar as leituras: {error}</Notice>;
  if (!data) return <Skeleton className="h-24 w-full" />;
  if (!data.readings.length) return <p className="text-xs text-ink-2">Sem leituras guardadas para esta viagem.</p>;
  const toggleRaw = (t: number) =>
    setRawOpen((o) => {
      const n = new Set(o);
      if (n.has(t)) n.delete(t);
      else n.add(t);
      return n;
    });
  const json = JSON.stringify(
    data.readings.map((r) => ({ t: new Date(r.t).toISOString(), byd: r.raw ?? null })),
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
      <span className="text-ink-3">sem posição guardada</span>
    );
  return (
    <div className="rounded-xl border border-line bg-surface-1">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <span className="text-xs font-semibold text-ink">
          {data.readings.length} {data.readings.length === 1 ? "leitura" : "leituras"} desta viagem
        </span>
        <div className="flex items-center gap-3 text-xs">
          <button
            onClick={() => {
              if (!allJson) track("trip_json_open");
              setAllJson(!allJson);
            }}
            className="font-semibold text-accent hover:underline pointer-coarse:py-2">
            {allJson ? "Ver como tabela" : "Ver tudo em JSON"}
          </button>
          <button
            onClick={() => {
              track("trip_json_copy");
              void navigator.clipboard?.writeText(json);
            }}
            className="font-semibold text-accent hover:underline pointer-coarse:py-2">
            Copiar JSON
          </button>
        </div>
      </div>
      <dl className="grid gap-1 border-b border-line px-4 py-2.5 text-xs sm:grid-cols-2">
        <div className="flex flex-wrap items-center gap-x-2">
          <dt className="inline-flex items-center gap-1.5 font-medium text-ink">
            <span className="h-2 w-2 rounded-full bg-good" /> Origem
          </dt>
          <dd>{place(trip.from, trip.fromApprox, "leitura anterior, mesmo conta-km")}</dd>
        </div>
        <div className="flex flex-wrap items-center gap-x-2">
          <dt className="inline-flex items-center gap-1.5 font-medium text-ink">
            <span className="h-2 w-2 rounded-full bg-critical" /> Destino
          </dt>
          <dd>{place(trip.to, trip.toApprox, "leitura seguinte, já estacionado")}</dd>
        </div>
      </dl>
      {allJson ? (
        <pre className="scroll-thin max-h-96 overflow-auto px-4 py-3 font-mono text-[11px] leading-relaxed text-ink-2">{json}</pre>
      ) : (
        <ul className="divide-y divide-line">
          {data.readings.map((r) => (
            <li key={r.t} className="px-4 py-2">
              <div className="tabular flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                <span className="w-12 font-medium text-ink">{time(r.t)}</span>
                <span className="w-20 text-ink-2">{SRC_LABEL[r.src] ?? r.src}</span>
                <span className="text-ink-2">
                  {fmt(r.soc, "%", 0)} · {fmt(r.odoKm, "km")} · {fmt(r.speed, "km/h", 0)}
                </span>
                <span className="font-mono text-[11px] text-ink-3">{r.lat != null && r.lon != null ? `${r.lat.toFixed(4)}, ${r.lon.toFixed(4)}` : "sem GPS"}</span>
                {r.raw ? (
                  <button onClick={() => toggleRaw(r.t)} aria-expanded={rawOpen.has(r.t)} className="ml-auto inline-flex items-center gap-1 font-semibold text-accent hover:underline pointer-coarse:py-2">
                    <IconChevron size={12} className={`transition ${rawOpen.has(r.t) ? "rotate-180" : ""}`} /> JSON da BYD
                  </button>
                ) : (
                  <span className="ml-auto text-ink-3">sem resposta guardada</span>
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
      {data.readings.some((r) => !r.raw) ? (
        <p className="border-t border-line px-4 py-2 text-[11px] text-ink-3">
          A resposta completa da BYD é guardada em cada leitura a partir de agora. Leituras mais antigas só a têm quando ficou no registo de eventos.
        </p>
      ) : null}
    </div>
  );
}

const NO_SPEED =
  "Sem velocidade média: nenhuma leitura apanhou o carro em andamento, por isso a hora real de partida não é conhecida.";

function speed(t: Trip) {
  if (t.avgSpeed !== null) return fmt(t.avgSpeed, "km/h", 0);
  return (
    <span className="text-[11px] text-ink-3 lg:text-xs" title={NO_SPEED}>
      sem leituras em andamento
    </span>
  );
}

function startTitle(t: Trip): string | undefined {
  if (t.startAfter === undefined) return undefined;
  const hm = (ms: number) => new Date(ms).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" });
  return `Partiu entre as ${hm(t.startAfter)} e as ${hm(t.end)}: a hora de partida mostrada é uma estimativa.`;
}

/** Price shown with the decimal comma, without currency: what the person types back. */
function priceText(v: number): string {
  return v.toLocaleString("pt-PT", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

/**
 * The cost of a trip or charge, with the price it used: its own (set here) or the default from Definições. A click
 * opens a small editor to set, change or clear its price. 0 is a real price (free charging); empty means default.
 */
function PriceCost({ kind, item, currency, vin, onSaved }: { kind: "trip" | "charge"; item: Trip | ChargeSession; currency: string; vin: string; onSaved: () => void }) {
  const noun = kind === "trip" ? "viagem" : "carga";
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
        setError(e.message);
      })
      .finally(() => setBusy(false));
  };

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => {
          setValue(item.ownPrice && item.priceKwh !== null ? priceText(item.priceKwh) : "");
          setError(null);
          setEditing(true);
        }}
        className="inline-flex flex-col items-end text-right hover:underline pointer-coarse:py-1"
        title={`Mudar o preço do kWh desta ${noun}`}
      >
        <span className="font-medium text-ink">{money(item.cost, currency)}</span>
        <span className="text-[11px] text-ink-3">
          {item.priceKwh === null ? "sem preço · definir" : item.ownPrice ? `${unit} · desta ${noun}` : `${unit} · padrão`}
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
        <span className="sr-only">Preço do kWh desta {noun}</span>
        <input
          autoFocus
          inputMode="decimal"
          autoComplete="off"
          value={value}
          onChange={(e) => setValue(cleanNumber(e.target.value, 4))}
          placeholder={item.priceKwh !== null && !item.ownPrice ? priceText(item.priceKwh) : "0,15"}
          className="w-20 rounded-md border border-line bg-surface-1 px-2 py-1 text-right text-sm text-ink pointer-coarse:py-2"
          aria-invalid={error ? true : undefined}
        />
        <span>{currency === "EUR" ? "€" : currency}/kWh</span>
      </label>
      <div className="flex items-center gap-2 text-xs">
        <button type="submit" disabled={busy} className="font-semibold text-accent hover:underline disabled:opacity-50 pointer-coarse:py-2">
          Guardar
        </button>
        {item.ownPrice ? (
          <button type="button" disabled={busy} onClick={() => save(null)} className="text-ink-2 hover:underline disabled:opacity-50 pointer-coarse:py-2">
            Usar o padrão
          </button>
        ) : null}
        <button type="button" disabled={busy} onClick={() => setEditing(false)} className="text-ink-3 hover:underline pointer-coarse:py-2">
          Cancelar
        </button>
      </div>
      {error ? <span className="max-w-48 text-[11px] text-critical">{error}</span> : null}
    </form>
  );
}
