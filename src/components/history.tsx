"use client";

import { startTransition, useEffect, useState } from "react";
import { track } from "@/lib/analytics/track";
import type { Json } from "@/lib/byd/types";
import { periodLabel } from "@/lib/history/period";
import type { HistoryReport } from "@/lib/history/types";
import { problem } from "@/lib/i18n";
import { pair } from "@/lib/i18n/lang";
import { Failure, type Said } from "@/lib/i18n/message";
import { DailyChart, type DailyMetric, SocChart } from "./charts";
import { ChargeTable } from "./history/charges";
import { BreakdownTable, PeriodBar } from "./history/period";
import { TripMapCard, TripTable } from "./history/trips";
import { IconBattery, IconBolt, IconChart, IconEuro, IconLeaf, IconPlug, IconRoute } from "./icons";
import { useI18n } from "./language";
import { LiveEvents, useLive } from "./live";
import { AppHeader, Footer, VehicleSelect } from "./nav";
import { AdminMark, Card, EmptyState, Kpi, Notice, Segmented, Skeleton, SkeletonCard, useTick } from "./ui";

export function History() {
  const { say, t } = useI18n();
  const [vehicles, setVehicles] = useState<Json[] | null>(null);
  const [vin, setVin] = useState<string | null>(null);
  const [report, setReport] = useState<HistoryReport | null>(null);
  const [error, setError] = useState<Said | null>(null);
  const [offline, setOffline] = useState<Said | null>(null);
  useTick();

  useEffect(() => {
    fetch("/api/vehicles")
      .then((r) => r.json())
      .then((res: { vehicles?: Json[]; error?: Said; offline?: boolean; warning?: Said }) => {
        if (res.error) throw new Failure(res.error);
        setOffline(res.offline ? (res.warning ?? pair("BYD unavailable", "BYD indisponível")) : null);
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
        .then((res: HistoryReport & { error?: Said }) => {
          if (res.error) throw new Failure(res.error);
          // Long lists and charts: drawn in small steps, so that a slow phone answers to touches meanwhile.
          startTransition(() => {
            setReport(res);
            setError(null);
          });
        })
        .catch((e: Error) => {
          track("load_error", { page: "history" });
          setError(problem(e));
        })
        .finally(() => startTransition(() => setLoading(false)));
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
            <h1 className="page-title">{t("History", "Histórico")}</h1>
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
  const mqtt = c.mqtt === "connected" ? t("connected", "ligadas") : c.mqtt === "connecting" ? t("connecting…", "a conectar…") : c.mqtt === "error" ? t("unavailable", "indisponíveis") : t("off", "desligadas");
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
        <span className="text-serious">{t("Paused: BYD refused the last login. Press Refresh on the Home page to try again.", "Em pausa: a BYD recusou o último login. Carrega em Atualizar na página Home para tentar de novo.")}</span>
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
