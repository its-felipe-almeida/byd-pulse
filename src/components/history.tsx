"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { Json } from "@/lib/byd/types";
import type { ChargeSession, HistoryReport, PeriodStats, Trip } from "@/lib/history/types";
import { fmt, fmtDate } from "@/lib/format";
import { DailyChart, SocChart, type DailyMetric } from "./charts";
import { IconBattery, IconBolt, IconChart, IconEuro, IconExternal, IconLeaf, IconPlug, IconRoute } from "./icons";
import { Card, EmptyState, Notice, Pill, Segmented, Skeleton, SkeletonCard, useTick } from "./ui";
import { AppHeader, Footer, VehicleSelect } from "./nav";
import { LiveEvents, useLive } from "./live";

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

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
    <a
      className="inline-flex items-center gap-0.5 font-medium text-accent hover:underline"
      href={`https://www.google.com/maps?q=${p.lat},${p.lon}`}
      target="_blank"
      rel="noreferrer"
    >
      {label}
      <IconExternal size={11} />
    </a>
  );
}

export function History() {
  const [vehicles, setVehicles] = useState<Json[] | null>(null);
  const [vin, setVin] = useState<string | null>(null);
  const [report, setReport] = useState<HistoryReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  useTick();

  useEffect(() => {
    fetch("/api/vehicles")
      .then((r) => r.json())
      .then((res: { vehicles?: Json[]; error?: string }) => {
        if (res.error) throw new Error(res.error);
        const list = res.vehicles ?? [];
        setVehicles(list);
        const preferred = list.find((v) => v.defaultCar) ?? list[0];
        setVin(preferred ? String(preferred.vin) : null);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  const [reloadKey, setReloadKey] = useState(0);
  // A new reading in the history (or a full refresh) re-reads the report straight away.
  const live = useLive(vin, (ev) => {
    if (ev.event === "history" || ev.source === "refresh") setReloadKey((k) => k + 1);
  });

  useEffect(() => {
    if (!vin) return;
    const load = () =>
      fetch(`/api/history/${encodeURIComponent(vin)}`)
        .then((r) => r.json())
        .then((res: HistoryReport & { error?: string }) => {
          if (res.error) throw new Error(res.error);
          setReport(res);
          setError(null);
        })
        .catch((e: Error) => setError(e.message));
    void load();
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, [vin, reloadKey]);

  return (
    <>
      <AppHeader current="history">
        <VehicleSelect vehicles={vehicles} vin={vin} onChange={setVin} />
        <LiveEvents events={live.events} status={live.status} backlogMax={live.backlogMax} />
      </AppHeader>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-6 pt-6 sm:px-6 sm:pt-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Histórico</h1>
            <p className="mt-1.5 text-sm text-ink-2">Cargas, viagens e consumo registados por este painel</p>
          </div>
          {report?.demo ? <Pill tone="warning">Modo demonstração</Pill> : null}
        </div>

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
        {report ? <Report r={report} /> : null}
      </main>
      <Footer />
    </>
  );
}

function CollectorBanner({ r }: { r: HistoryReport }) {
  if (r.demo) {
    return (
      <Notice tone="warning">
        Dados simulados de 30 dias. Com a sua conta configurada, o histórico real começa a ser gravado assim que o servidor do painel arranca.
      </Notice>
    );
  }
  const c = r.collector;
  const mqtt = c.mqtt === "connected" ? "ligadas" : c.mqtt === "connecting" ? "a ligar…" : c.mqtt === "error" ? "indisponíveis" : "desligadas";
  return (
    <div className="animate-in flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-line bg-surface-1 px-4 py-3 text-sm shadow-card">
      <span className="flex items-center gap-2 font-medium">
        <span className="relative flex h-2.5 w-2.5">
          {c.running ? <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-good opacity-60" /> : null}
          <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${c.running ? "bg-good" : "bg-critical"}`} />
        </span>
        {c.running ? "A gravar" : "Coletor parado"}
      </span>
      <Meta label="Notificações em tempo real" value={mqtt} />
      <Meta
        label="Consulta ao carro"
        value={`${c.pollMinutes > 0 ? `a cada ${c.pollMinutes} min` : "desligada"}${c.lastPoll ? `, última às ${time(c.lastPoll)}` : ""}`}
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
    <div className="animate-in rounded-2xl border border-line bg-surface-1 p-4 shadow-card">
      <div className="flex items-center gap-2 text-xs font-medium text-ink-2">
        <span className="grid h-6 w-6 place-items-center rounded-md bg-surface-2 text-ink-2">{icon}</span>
        {label}
      </div>
      <div className="tabular mt-3 text-2xl font-semibold tracking-tight">{value}</div>
      {hint ? <div className="mt-0.5 text-xs text-ink-2">{hint}</div> : null}
    </div>
  );
}

function Report({ r }: { r: HistoryReport }) {
  const cur = r.currency;
  const empty = !r.trips.length && !r.charges.length;
  const [metric, setMetric] = useState<DailyMetric>("km");
  return (
    <div className="space-y-4">
      <CollectorBanner r={r} />

      {empty ? (
        <Card>
          <EmptyState icon={<IconChart />} title="Ainda sem histórico">
            A nuvem da BYD não guarda histórico de cargas nem de viagens, por isso o painel constrói o seu a partir de agora. Deixe o servidor a correr: cada carga e
            cada viagem passam a aparecer aqui. Cargas e viagens anteriores não podem ser recuperadas.
          </EmptyState>
        </Card>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
        <Kpi icon={<IconRoute size={14} />} label="Distância" value={fmt(r.totals.km, "km", 0)} hint={`${r.totals.trips} viagens`} />
        <Kpi icon={<IconBattery size={14} />} label="Energia gasta" value={fmt(r.totals.kwhUsed, "kWh", 0)} />
        <Kpi icon={<IconLeaf size={14} />} label="Consumo médio" value={fmt(r.totals.kwhPer100)} hint="kWh/100 km" />
        <Kpi icon={<IconPlug size={14} />} label="Energia carregada" value={fmt(r.totals.kwhCharged, "kWh", 0)} hint={`${r.totals.charges} cargas`} />
        <Kpi
          icon={<IconEuro size={14} />}
          label="Custo das cargas"
          value={money(r.totals.cost, cur)}
          hint={r.pricePerKwh ? `${money(r.pricePerKwh, cur)}/kWh` : "Defina BYD_PRICE_KWH"}
        />
        <Kpi
          icon={<IconEuro size={14} />}
          label="Custo por 100 km"
          value={money(r.totals.kwhPer100 !== null && r.pricePerKwh ? r.totals.kwhPer100 * r.pricePerKwh : null, cur)}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card
          title={metric === "km" ? "Quilómetros por dia" : "Energia gasta por dia"}
          icon={<IconChart size={16} />}
          subtitle="Últimos 30 dias"
          className="lg:col-span-2"
          action={
            <Segmented
              label="Métrica"
              value={metric}
              onChange={setMetric}
              options={[
                { value: "km", label: "km" },
                { value: "kwhUsed", label: "kWh" },
              ]}
            />
          }
        >
          <div className="mt-6">
            <DailyChart days={r.days} metric={metric} />
          </div>
        </Card>
        <Card title="Por mês" icon={<IconChart size={16} />}>
          <MonthTable months={r.months} currency={cur} />
        </Card>
      </div>

      {r.socSeries.length > 1 ? (
        <Card title="Nível da bateria" icon={<IconBattery size={16} />} subtitle="Últimos 14 dias, a partir das leituras gravadas">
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
        <ChargeTable charges={r.charges} currency={cur} />
      </Card>

      <Card title="Viagens" icon={<IconRoute size={16} />} subtitle="Consumo calculado pela variação da bateria entre a partida e a chegada" padded={false}>
        <TripTable trips={r.trips} currency={cur} />
      </Card>
    </div>
  );
}

function MonthTable({ months, currency }: { months: PeriodStats[]; currency: string }) {
  if (!months.length) return <EmptyState icon={<IconChart />} title="Sem dados ainda" />;
  return (
    <table className="tabular w-full text-sm">
      <thead className="text-xs text-ink-3">
        <tr>
          <th className="pb-2 text-left font-medium">Mês</th>
          <th className="pb-2 text-right font-medium">km</th>
          <th className="pb-2 text-right font-medium">kWh/100</th>
          <th className="pb-2 text-right font-medium">Carregado</th>
          <th className="pb-2 text-right font-medium">Custo</th>
        </tr>
      </thead>
      <tbody>
        {[...months].reverse().map((m) => {
          const [y, mo] = m.key.split("-").map(Number);
          return (
            <tr key={m.key} className="border-t border-line">
              <td className="py-2.5 font-medium">{`${MONTHS[mo - 1]} ${y}`}</td>
              <td className="py-2.5 text-right">{fmt(m.km, "", 0)}</td>
              <td className="py-2.5 text-right">{fmt(m.kwhPer100)}</td>
              <td className="py-2.5 text-right">{fmt(m.kwhCharged, "kWh", 0)}</td>
              <td className="py-2.5 text-right">{money(m.cost, currency)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const TH = "px-3 py-2.5 font-medium first:pl-5 last:pr-5";
const TD = "px-3 py-3 first:pl-5 last:pr-5";

function ShowMore({ total, shown, open, onToggle, noun }: { total: number; shown: number; open: boolean; onToggle: () => void; noun: string }) {
  if (total <= shown && !open) return null;
  return (
    <div className="border-t border-line px-5 py-3">
      <button className="text-sm font-semibold text-accent hover:underline" onClick={onToggle}>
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

function ChargeTable({ charges: all, currency }: { charges: ChargeSession[]; currency: string }) {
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
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium first-letter:uppercase">{day(c.start)}</span>
              <span className="tabular text-sm font-semibold">{fmt(c.kwh, "kWh")}</span>
            </div>
            <div className="tabular mt-1 flex items-center justify-between gap-2 text-xs text-ink-2">
              <span>
                {c.approximate ? "≈ " : ""}
                {time(c.start)}–{time(c.end)} · {duration(c.end - c.start)} · {c.socStart}% → {c.socEnd}%
              </span>
              <span>{money(c.cost, currency)}</span>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <KindPill kind={c.kind} />
              <span className="text-xs text-ink-2">{fmt(c.maxPowerKw ?? c.avgPowerKw, "kW")}</span>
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
                <td className={`${TD} text-right`}>{fmt(c.maxPowerKw ?? c.avgPowerKw, "kW")}</td>
                <td className={TD}>
                  <KindPill kind={c.kind} />
                </td>
                <td className={`${TD} text-right`}>{money(c.cost, currency)}</td>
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

function TripTable({ trips: all, currency }: { trips: Trip[]; currency: string }) {
  const [showAll, setShowAll] = useState(false);
  if (!all.length)
    return (
      <EmptyState icon={<IconRoute />} title="Nenhuma viagem registada ainda">
        As viagens aparecem aqui depois de conduzir com o servidor a correr.
      </EmptyState>
    );
  const trips = showAll ? all : all.slice(0, 12);
  const approxTitle = "Viagem curta: a bateria é medida em passos de 1 %, por isso o valor é aproximado";
  return (
    <>
      <ul className="divide-y divide-line border-t border-line lg:hidden">
        {trips.map((t) => (
          <li key={t.start} className="px-5 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium first-letter:uppercase">{day(t.start)}</span>
              <span className="tabular text-sm font-semibold">{fmt(t.km, "km")}</span>
            </div>
            <div className="tabular mt-1 flex items-center justify-between gap-2 text-xs text-ink-2">
              <span>
                {t.approximate ? "≈ " : ""}
                {time(t.start)}–{time(t.end)} · {fmt(t.avgSpeed, "km/h", 0)}
              </span>
              <span>
                {t.lowPrecision ? "≈ " : ""}
                {fmt(t.kwhPer100, "kWh/100km")}
              </span>
            </div>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto lg:block">
        <table className="tabular w-full text-sm">
          <thead className="border-y border-line bg-surface-2/60 text-xs text-ink-2">
            <tr>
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
              <tr key={t.start} className="border-b border-line transition last:border-b-0 hover:bg-surface-2/60">
                <td className={`${TD} font-medium first-letter:uppercase`}>{day(t.start)}</td>
                <td className={`${TD} text-ink-2`}>
                  {t.approximate ? "≈ " : ""}
                  {time(t.start)} – {time(t.end)}
                </td>
                <td className={`${TD} text-right font-semibold`}>{fmt(t.km, "km")}</td>
                <td className={TD}>{t.socStart !== null && t.socEnd !== null ? <SocRange from={t.socStart} to={t.socEnd} /> : <span className="text-ink-3">—</span>}</td>
                <td className={`${TD} text-right`}>{fmt(t.kwh, "kWh")}</td>
                <td className={`${TD} text-right`} title={t.lowPrecision ? approxTitle : undefined}>
                  {t.lowPrecision ? <span className="text-ink-3">≈ </span> : ""}
                  {fmt(t.kwhPer100)} <span className="text-xs text-ink-3">kWh/100km</span>
                </td>
                <td className={`${TD} text-right`}>{fmt(t.avgSpeed, "km/h", 0)}</td>
                <td className={`${TD} text-right`}>{money(t.cost, currency)}</td>
                <td className={`${TD} whitespace-nowrap text-right`}>
                  {mapLink(t.from, "Partida")} <span className="text-ink-3">·</span> {mapLink(t.to, "Chegada")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ShowMore total={all.length} shown={12} open={showAll} onToggle={() => setShowAll((v) => !v)} noun="viagens" />
    </>
  );
}
