"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Json, VehicleOverview } from "@/lib/byd/types";
import {
  CHARGE_LABEL,
  DOOR,
  LOCK,
  WINDOW,
  chargeStatus,
  fmt,
  fmtDate,
  normalizeUnit,
  num,
  powerGear,
  seatLevel,
  sentry,
  steeringHeat,
  str,
  timeAgo,
  tireUnit,
  toDate,
} from "@/lib/format";
import { BatteryRing, DistributionBar } from "./charts";
import {
  IconAlert,
  IconBattery,
  IconBell,
  IconBolt,
  IconCar,
  IconCheck,
  IconExternal,
  IconFan,
  IconGauge,
  IconLeaf,
  IconLock,
  IconOdometer,
  IconPie,
  IconPin,
  IconPlug,
  IconRefresh,
  IconShield,
  IconThermo,
  IconTire,
  IconUnlock,
  IconWrench,
} from "./icons";
import { Card, EmptyState, Notice, Pill, Row, Skeleton, SkeletonCard, Stat, useTick, type Tone } from "./ui";
import { RawData } from "./raw-data";
import { AppHeader, Footer, VehicleSelect } from "./nav";
import { LiveEvents, LiveToast, applyPatch, useLive } from "./live";
import type { LiveEvent } from "@/lib/live/types";

type VehiclesResponse = { demo: boolean; vehicles: Json[]; error?: string };
type OverviewResponse = VehicleOverview & { cached?: boolean; error?: string };

export function Dashboard() {
  const [vehicles, setVehicles] = useState<Json[] | null>(null);
  const [demo, setDemo] = useState(false);
  const [vin, setVin] = useState<string | null>(null);
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useTick();

  const loadVehicles = useCallback(() => {
    setError(null);
    fetch("/api/vehicles")
      .then((r) => r.json() as Promise<VehiclesResponse>)
      .then((res) => {
        if (res.error) throw new Error(res.error);
        setVehicles(res.vehicles);
        setDemo(res.demo);
        const preferred = res.vehicles.find((v) => v.defaultCar) ?? res.vehicles[0];
        setVin(preferred ? String(preferred.vin) : null);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    // Initial vehicle list; the fetch updates state when it resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadVehicles();
  }, [loadVehicles]);

  const load = useCallback(
    async (force: boolean) => {
      if (!vin) return;
      setLoading(true);
      setError(null);
      try {
        const res = (await (await fetch(`/api/vehicles/${encodeURIComponent(vin)}${force ? "?refresh=1" : ""}`)).json()) as OverviewResponse;
        if (res.error) throw new Error(res.error);
        setData(res);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [vin],
  );

  useEffect(() => {
    // Initial load for the selected car; the fetch updates state when it resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(false);
  }, [load]);

  // Live updates: merge BYD pushes as they arrive; re-read the server's copy after other events.
  const [toast, setToast] = useState<LiveEvent | null>(null);
  const clearToast = useCallback(() => setToast(null), []);
  const peek = useCallback(async () => {
    if (!vin) return;
    try {
      const r = await fetch(`/api/vehicles/${encodeURIComponent(vin)}?peek=1`);
      if (r.status !== 200) return;
      const fresh = (await r.json()) as OverviewResponse;
      if (fresh.error) return;
      setData((cur) => {
        if (!cur) return fresh;
        const stamp = (d: OverviewResponse) => Math.max(d.fetchedAt, d.liveAt ?? 0);
        return stamp(fresh) >= stamp(cur) ? fresh : cur;
      });
    } catch {
      // offline: the next tick tries again
    }
  }, [vin]);
  const live = useLive(vin, (ev) => {
    if (ev.patch) setData((cur) => (cur ? applyPatch(cur, ev) : cur));
    else if (ev.source === "refresh" || ev.source === "mqtt") void peek();
    if (ev.changes.length) setToast(ev);
  });
  const liveStatus = useRef<string>("connecting");
  useEffect(() => {
    liveStatus.current = live.status;
  }, [live.status]);
  // Automatic check while the page is open: BYD does not push lock/door changes by itself.
  // The interval is a server setting (Configurações), shared by every browser.
  const [auto, setAuto] = useState(60);
  useEffect(() => {
    let off = false;
    fetch("/api/settings", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { settings?: { key: string; value: string }[] } | null) => {
        const v = Number(j?.settings?.find((x) => x.key === "UI_AUTO_CHECK_SECONDS")?.value);
        if (!off && Number.isFinite(v)) setAuto(v);
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, []);
  const [checking, setChecking] = useState(false);
  const [nextAt, setNextAt] = useState<number | null>(null);
  const lastCheck = useRef(0);
  const quickCheck = useCallback(async () => {
    if (!vin) return;
    lastCheck.current = Date.now();
    setChecking(true);
    try {
      await fetch(`/api/vehicles/${encodeURIComponent(vin)}/realtime`, { method: "POST" });
      // The result arrives through the live stream; read the server's copy too in case it is down.
      if (liveStatus.current !== "open") await peek();
    } catch {
      // next tick
    } finally {
      setChecking(false);
    }
  }, [vin, peek]);
  const hasData = data !== null;
  useEffect(() => {
    if (!auto || !hasData) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setNextAt(null);
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    if (!lastCheck.current) lastCheck.current = Date.now();
    const schedule = () => {
      if (stopped) return;
      clearTimeout(timer);
      if (document.visibilityState !== "visible") {
        setNextAt(null); // paused while the page is hidden
        return;
      }
      const at = Math.max(Date.now(), lastCheck.current + auto * 1000);
      setNextAt(at);
      timer = setTimeout(async () => {
        if (document.visibilityState !== "visible") return schedule();
        setNextAt(null);
        await quickCheck();
        schedule();
      }, at - Date.now());
    };
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [auto, quickCheck, hasData]);

  useEffect(() => {
    // Fallback when the live stream is down: read the server's copy (never wakes the car).
    const tick = () => {
      if (document.visibilityState === "visible") void peek();
    };
    const id = setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [peek]);

  const vehicle = data?.vehicle ?? vehicles?.find((v) => v.vin === vin) ?? null;
  const name = str(vehicle?.autoAlias) ?? str(vehicle?.outModelType) ?? str(vehicle?.modelName) ?? "O meu carro";
  const model = str(vehicle?.outModelType) ?? str(vehicle?.modelName);
  const plate = str(vehicle?.autoPlate);

  return (
    <>
      <AppHeader current="live">
        <VehicleSelect vehicles={vehicles} vin={vin} onChange={setVin} />
        <LiveEvents events={live.events} status={live.status} backlogMax={live.backlogMax} />
        <button
          onClick={() => load(true)}
          disabled={loading || !vin}
          title="Pede dados novos ao carro. Cada atualização acorda o carro."
          className="inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-3 text-sm font-semibold text-accent-ink shadow-sm transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 sm:px-4"
        >
          <IconRefresh size={16} className={loading ? "animate-spin" : ""} />
          <span className="hidden sm:inline">{loading ? "A contactar o carro…" : "Atualizar"}</span>
        </button>
      </AppHeader>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-6 pt-6 sm:px-6 sm:pt-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            {vehicle ? (
              <>
                <h1 className="truncate text-2xl font-semibold tracking-tight sm:text-3xl">{name}</h1>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-2">
                  {model && model !== name ? <span>{model}</span> : null}
                  {plate ? (
                    <span className="rounded-md border border-line-strong bg-surface-1 px-2 py-0.5 font-mono text-xs font-medium tracking-wider text-ink">{plate}</span>
                  ) : null}
                  {demo ? <Pill tone="warning">Modo demonstração</Pill> : null}
                </div>
              </>
            ) : (
              <>
                <Skeleton className="h-8 w-56" />
                <Skeleton className="mt-3 h-5 w-40" />
              </>
            )}
          </div>
          {data ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-2">
              <span
                className={`h-2 w-2 rounded-full ${loading ? "animate-pulse bg-accent" : live.status === "open" ? "bg-good" : "bg-warning"}`}
                aria-hidden
              />
              <span>
                {live.status === "open" ? "Ao vivo" : live.status === "connecting" ? "A ligar…" : "Sem ligação ao vivo"}
                <span className="text-ink-3"> · </span>
                {data.liveAt && data.liveAt > data.fetchedAt ? `último aviso do carro ${timeAgo(data.liveAt)}` : `leitura completa ${timeAgo(data.fetchedAt)}`}
              </span>
              {auto ? (
                <span className="inline-flex items-center gap-2" title="Enquanto a página está aberta, pergunta o estado ao carro. Muda o intervalo em Definições.">
                  <span className="text-ink-3">·</span>
                  {checking ? <span className="text-accent">A verificar o carro…</span> : <Countdown at={nextAt} />}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>

        {error ? (
          <Notice
            tone="critical"
            action={
              <button onClick={() => (vin ? load(false) : loadVehicles())} className="shrink-0 text-sm font-semibold text-accent hover:underline">
                Tentar de novo
              </button>
            }
          >
            <span className="font-medium">Não foi possível obter os dados.</span> <span className="text-ink-2">{error}</span>
          </Notice>
        ) : null}

        {!data && !error ? (
          vehicles && !vehicles.length ? (
            <Card>
              <EmptyState icon={<IconCar />} title="Nenhum veículo nesta conta">
                Confirme que o e-mail em BYD_USERNAME é o mesmo da app BYD e que o carro aparece lá.
              </EmptyState>
            </Card>
          ) : (
            <LoadingGrid />
          )
        ) : null}

        {data ? <Overview data={data} /> : null}
      </main>
      <Footer />
      <LiveToast ev={toast} onDone={clearToast} />
    </>
  );
}

function LoadingGrid() {
  return (
    <div>
      <p className="mb-4 flex items-center gap-2 text-sm text-ink-2">
        <IconRefresh size={14} className="animate-spin" />A ligar à nuvem da BYD… a primeira leitura pode demorar até 30 segundos.
      </p>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        <SkeletonCard className="md:col-span-2 h-72" lines={5} />
        <SkeletonCard className="h-72" lines={5} />
        <SkeletonCard className="md:col-span-2" />
        <SkeletonCard />
      </div>
    </div>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="col-span-full mt-4 text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">{children}</h2>;
}

function Overview({ data }: { data: OverviewResponse }) {
  const rt = data.realtime;
  const ch = data.charging;
  const status = chargeStatus(rt, ch);
  const soc = num(rt?.elecPercent, { negativeIsNull: true }) ?? num(ch?.soc, { negativeIsNull: true }) ?? num(rt?.powerBattery, { negativeIsNull: true });
  const range = num(rt?.enduranceMileage, { negativeIsNull: true }) ?? num(rt?.evEndurance, { negativeIsNull: true });
  const fuelRange = num(rt?.oilEndurance, { negativeIsNull: true });
  const fuelPct = num(rt?.oilPercent, { negativeIsNull: true });
  const odometer = num(rt?.totalMileage) ?? num(data.vehicle.totalMileage);
  const online = rt ? num(rt.onlineState) : null;
  const fullH = num(ch?.fullHour ?? rt?.fullHour, { negativeIsNull: true });
  const fullM = num(ch?.fullMinute ?? rt?.fullMinute, { negativeIsNull: true });
  const chargePower = num(ch?.chargePower ?? rt?.chargePower);
  const rate = num(rt?.rate);
  const updated = toDate(rt?.time) ?? toDate(ch?.updateTime);
  const charging = status === "charging";
  const power = charging ? (chargePower ?? (rate !== null && rate > -999 ? Math.abs(rate) : null)) : null;
  const powerUnit = str(ch?.chargePowerUnit ?? rt?.chargePowerUnit) ?? "kW";
  const minsLeft = fullH !== null || fullM !== null ? (fullH ?? 0) * 60 + (fullM ?? 0) : null;
  const doneAt = charging && minsLeft ? new Date(data.fetchedAt + minsLeft * 60_000) : null;
  const glance = glanceItems(rt);

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      {/* Battery hero */}
      <Card
        title="Bateria e autonomia"
        icon={<IconBattery size={16} />}
        subtitle={updated ? `Leitura do carro de ${fmtDate(updated)}` : undefined}
        error={data.errors.realtime}
        className="md:col-span-2"
        action={online === null ? null : online > 0 ? <Pill tone="good">Online</Pill> : <Pill tone="neutral">Em repouso</Pill>}
      >
        <div className="flex items-center gap-5 sm:gap-8">
          <BatteryRing percent={soc} charging={charging} className="h-32 w-32 sm:h-44 sm:w-44" />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium text-ink-2">Autonomia elétrica</div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="tabular text-4xl font-semibold tracking-tight sm:text-5xl">{fmt(range, "", 0)}</span>
              <span className="text-base font-medium text-ink-2 sm:text-lg">km</span>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5">
              <Pill tone={charging ? "good" : status === "plugged" || status === "scheduled" ? "accent" : "neutral"} icon={charging ? <IconBolt size={12} /> : <IconPlug size={12} />}>
                {CHARGE_LABEL[status]}
                {power !== null ? ` · ${fmt(power, powerUnit)}` : ""}
              </Pill>
              {doneAt ? (
                <span className="text-sm text-ink-2">
                  Completa às{" "}
                  <span className="font-medium text-ink">{doneAt.toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" })}</span>
                  <span className="hidden text-ink-3 sm:inline"> · {fullH ?? 0} h {String(fullM ?? 0).padStart(2, "0")} min</span>
                </span>
              ) : null}
            </div>
          </div>
        </div>
        <div className="mt-6 grid grid-cols-3 gap-x-4 gap-y-4 border-t border-line pt-5 sm:gap-x-6">
          <Stat icon={<IconOdometer size={14} />} label="Quilómetros" value={fmt(odometer, "", 0)} unit="km" />
          <Stat icon={<IconGauge size={14} />} label="Velocidade" value={fmt(num(rt?.speed), "", 0)} unit="km/h" hint={powerGear(rt?.powerGear) ?? undefined} />
          {fuelRange !== null || fuelPct !== null ? (
            <Stat label="Combustível" value={fmt(fuelRange, "", 0)} unit="km" hint={fuelPct !== null ? `Depósito ${fmt(fuelPct, "%")}` : undefined} />
          ) : (
            charging ? (
              <Stat icon={<IconBolt size={14} />} label="Potência de carga" value={power !== null ? fmt(power) : "—"} unit={power !== null ? powerUnit : undefined} />
            ) : (
              <Stat icon={<IconThermo size={14} />} label="Interior" value={fmt(num(rt?.tempInCar), "", 0)} unit="°C" />
            )
          )}
        </div>
        {glance.length ? (
          <div className="mt-6 flex flex-wrap gap-2 border-t border-line pt-4">
            {glance.map((g) => (
              <Pill key={g.label} tone={g.tone} icon={g.icon}>
                {g.label}
              </Pill>
            ))}
          </div>
        ) : null}
      </Card>

      <LocationCard gps={data.gps} error={data.errors.gps} />

      <ConsumptionCard energy={data.energy} rt={rt} error={data.errors.energy} />
      <DistributionCard energy={data.energy} />

      <SectionTitle>Estado do veículo</SectionTitle>
      <SecurityCard rt={rt} />
      <TiresCard rt={rt} />
      <ClimateCard rt={rt} />
      <SystemsCard rt={rt} />
      <ChargingCard ch={ch} rt={rt} error={data.errors.charging} />
      <NotificationsCard items={data.notifications} error={data.errors.notifications} />

      <SectionTitle>Veículo</SectionTitle>
      <MaintenanceCard records={data.maintenance} error={data.errors.maintenance} />
      <VehicleCard vehicle={data.vehicle} />
      <div className="md:col-span-2 xl:col-span-3">
        <RawData data={data} />
      </div>
    </div>
  );
}

/** One-line summary chips under the hero, so the important states are visible without scrolling. */
function glanceItems(rt: Json | null): { label: string; tone: Tone; icon?: ReactNode }[] {
  if (!rt) return [];
  const out: { label: string; tone: Tone; icon?: ReactNode }[] = [];
  const locks = ["leftFrontDoorLock", "rightFrontDoorLock", "leftRearDoorLock", "rightRearDoorLock"].map((k) => LOCK(rt[k])).filter(Boolean);
  if (locks.length) {
    const locked = locks.every((l) => l === "Trancada");
    out.push({ label: locked ? "Trancado" : "Destrancado", tone: locked ? "good" : "warning", icon: locked ? <IconLock size={12} /> : <IconUnlock size={12} /> });
  }
  const open = [...DOORS.map(([, d]) => DOOR(rt[d])), DOOR(rt.backCover ?? rt.trunkLid), DOOR(rt.forehold), ...WINDOWS.map(([, k]) => WINDOW(rt[k]))].filter(
    (s) => s === "Aberta",
  ).length;
  out.push(open ? { label: `${open} ${open === 1 ? "abertura" : "aberturas"}`, tone: "warning" } : { label: "Tudo fechado", tone: "good" });
  const tpms = num(rt.tirepressureSystem, { negativeIsNull: true });
  if (tpms !== null) out.push(tpms > 0 ? { label: "Alerta nos pneus", tone: "warning" } : { label: "Pneus OK", tone: "good", icon: <IconTire size={12} /> });
  const alerts = SYSTEMS.map(([, k]) => num(rt[k], { negativeIsNull: true })).filter((v) => v !== null && v > 0).length;
  out.push(alerts ? { label: `${alerts} ${alerts === 1 ? "alerta" : "alertas"} de sistema`, tone: "critical" } : { label: "Sistemas OK", tone: "good", icon: <IconShield size={12} /> });
  const inside = num(rt.tempInCar);
  if (inside !== null) out.push({ label: `${fmt(inside, "°C", 0)} no interior`, tone: "neutral", icon: <IconThermo size={12} /> });
  return out;
}

function LocationCard({ gps, error }: { gps: Json | null; error?: string }) {
  const lat = num(gps?.latitude);
  const lon = num(gps?.longitude);
  const valid = lat !== null && lon !== null && !(lat === 0 && lon === 0);
  const d = 0.006;
  return (
    <Card
      title="Localização"
      icon={<IconPin size={16} />}
      className="md:col-span-2 xl:col-span-1"
      subtitle={gps ? `GPS ${timeAgo(gps.gpsTimeStamp ?? gps.time)}` : undefined}
      error={error}
      action={
        valid ? (
          <a
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-accent ring-1 ring-inset ring-line transition hover:bg-surface-2"
            href={`https://www.google.com/maps?q=${lat},${lon}`}
            target="_blank"
            rel="noreferrer"
          >
            Google Maps <IconExternal size={12} />
          </a>
        ) : null
      }
    >
      {valid ? (
        <div className="flex flex-1 flex-col">
          <div className="relative min-h-52 flex-1 overflow-hidden rounded-xl border border-line bg-surface-2">
            <iframe
              title="Mapa com a posição do carro"
              className="map-frame absolute inset-0 h-full w-full"
              loading="lazy"
              src={`https://www.openstreetmap.org/export/embed.html?bbox=${lon - d},${lat - d},${lon + d},${lat + d}&layer=mapnik&marker=${lat},${lon}`}
            />
          </div>
          <div className="tabular mt-3 font-mono text-xs text-ink-3">
            {lat.toFixed(5)}, {lon.toFixed(5)}
          </div>
        </div>
      ) : (
        <EmptyState icon={<IconPin />} title="Localização indisponível">
          O carro ainda não enviou a posição GPS.
        </EmptyState>
      )}
    </Card>
  );
}

function ConsumptionCard({ energy, rt, error }: { energy: Json | null; rt: Json | null; error?: string }) {
  const cum = (energy?.cumulativeEnergyConsumption ?? {}) as Json;
  const near = (energy?.nearestEnergyConsumption ?? {}) as Json;
  const lifetime = num(cum.avgEvConsumption) ?? num(rt?.totalEnergy);
  const last50 = num(near.avgEvConsumption) ?? num(rt?.recent50kmEnergy) ?? num(rt?.nearestEnergyConsumption);
  const oil = num(cum.avgOilConsumption);
  const unit = normalizeUnit(cum.evUnit) || "kWh/100km";
  const delta = lifetime && last50 ? ((last50 - lifetime) / lifetime) * 100 : null;
  const max = Math.max(lifetime ?? 0, last50 ?? 0) || 1;
  return (
    <Card
      title="Consumo"
      icon={<IconLeaf size={16} />}
      subtitle="Médias calculadas pela BYD"
      error={error}
      className="md:col-span-2"
      action={
        <Link href="/history" className="text-xs font-semibold text-accent hover:underline">
          Ver por viagem →
        </Link>
      }
    >
      <div className="grid gap-6 sm:grid-cols-[1fr_1.1fr] sm:items-center">
        <div className="grid grid-cols-2 gap-4">
          <Stat label="Média geral" value={fmt(lifetime)} unit={unit} size="lg" />
          <Stat label="Últimos 50 km" value={fmt(last50)} unit={normalizeUnit(near.evUnit) || "kWh/100km"} size="lg" />
          <Stat label="Energia nos últimos 50 km" value={fmt(num(near.evConsumption))} unit={normalizeUnit(near.evValueUnit) || "kWh"} />
          {oil !== null ? <Stat label="Média de combustível" value={fmt(oil)} unit={normalizeUnit(cum.oilUnit)} /> : null}
        </div>
        {lifetime !== null && last50 !== null ? (
          <div className="rounded-xl bg-surface-2 p-4">
            {[
              { label: "Últimos 50 km", v: last50, color: "var(--series-1)" },
              { label: "Média geral", v: lifetime, color: "var(--axis)" },
            ].map((b) => (
              <div key={b.label} className="mb-3 last:mb-0">
                <div className="mb-1.5 flex justify-between text-xs">
                  <span className="text-ink-2">{b.label}</span>
                  <span className="tabular font-medium">{fmt(b.v)}</span>
                </div>
                <div className="h-2 rounded-full bg-surface-3">
                  <div className="h-2 rounded-full" style={{ width: `${(b.v / max) * 100}%`, background: b.color }} />
                </div>
              </div>
            ))}
            {delta !== null && Math.abs(delta) >= 1 ? (
              <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-2">
                {delta < 0 ? <IconCheck size={14} className="text-good" /> : <IconAlert size={14} className="text-warning" />}
                Nos últimos 50 km gastou <span className="font-semibold text-ink">{fmt(Math.abs(delta), "%", 0)} {delta < 0 ? "menos" : "mais"}</span> do que a sua média.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </Card>
  );
}

function DistributionCard({ energy }: { energy: Json | null }) {
  const near = (energy?.nearestEnergyConsumption ?? {}) as Json;
  const parts = [
    { label: "Tração", value: num(near.driveDistribution) ?? 0 },
    { label: "Climatização", value: num(near.airDistribution) ?? 0 },
    { label: "Eletrónica", value: num(near.electDistribution) ?? 0 },
    { label: "Outros", value: num(near.otherDistribution) ?? 0 },
  ];
  return (
    <Card title="Para onde foi a energia" icon={<IconPie size={16} />} subtitle="Últimos 50 km" className="md:col-span-2 xl:col-span-1">
      <DistributionBar parts={parts} />
    </Card>
  );
}

const DOORS: [string, string, string][] = [
  ["Frente esq.", "leftFrontDoor", "leftFrontDoorLock"],
  ["Frente dir.", "rightFrontDoor", "rightFrontDoorLock"],
  ["Trás esq.", "leftRearDoor", "leftRearDoorLock"],
  ["Trás dir.", "rightRearDoor", "rightRearDoorLock"],
];
const WINDOWS: [string, string][] = [
  ["frente esq.", "leftFrontWindow"],
  ["frente dir.", "rightFrontWindow"],
  ["trás esq.", "leftRearWindow"],
  ["trás dir.", "rightRearWindow"],
  ["teto de abrir", "skylight"],
];
const SYSTEMS: [string, string][] = [
  ["Sistema de propulsão", "powerSystem"],
  ["Travões ABS", "abs"],
  ["Controlo de estabilidade (ESP)", "esp"],
  ["Direção assistida (EPS)", "eps"],
  ["Airbags (SRS)", "srs"],
  ["Revisão necessária (SVS)", "svs"],
  ["Temperatura do arrefecimento", "ect"],
  ["Pressão dos pneus", "tirepressureSystem"],
];

function SecurityCard({ rt }: { rt: Json | null }) {
  const locks = DOORS.map(([, , l]) => LOCK(rt?.[l])).filter(Boolean);
  const allLocked = locks.length > 0 && locks.every((l) => l === "Trancada");
  const trunk = DOOR(rt?.backCover ?? rt?.trunkLid);
  const hood = DOOR(rt?.forehold);
  const sentryLabel = sentry(rt?.sentryStatus);
  const windows = WINDOWS.map(([label, k]) => ({ label, s: WINDOW(rt?.[k]) })).filter((w) => w.s);
  const openWindows = windows.filter((w) => w.s === "Aberta");
  return (
    <Card
      title="Portas e fechos"
      icon={allLocked ? <IconLock size={16} /> : <IconUnlock size={16} />}
      action={locks.length ? allLocked ? <Pill tone="good">Trancado</Pill> : <Pill tone="warning">Destrancado</Pill> : null}
    >
      <div className="mb-3 grid grid-cols-2 gap-2">
        {DOORS.map(([label, d, l]) => {
          const door = DOOR(rt?.[d]);
          const lock = LOCK(rt?.[l]);
          const bad = door === "Aberta" || lock === "Destrancada";
          return (
            <div key={d} className={`rounded-xl p-3 ring-1 ring-inset ${bad ? "bg-warning/10 ring-warning/30" : "bg-surface-2 ring-line"}`}>
              <div className="text-xs text-ink-2">{label}</div>
              <div className="mt-1 flex items-center gap-1.5 text-sm font-medium">
                {lock === "Destrancada" ? <IconUnlock size={14} className="text-warning" /> : lock ? <IconLock size={14} className="text-good" /> : null}
                {door ?? "—"}
              </div>
            </div>
          );
        })}
      </div>
      <Row label="Porta-bagagens">
        <Pill tone={trunk === "Aberta" ? "warning" : trunk ? "good" : "neutral"}>{trunk ?? "—"}</Pill>
      </Row>
      <Row label="Capô">
        <Pill tone={hood === "Aberta" ? "warning" : hood ? "good" : "neutral"}>{hood ?? "—"}</Pill>
      </Row>
      {windows.length ? (
        <Row label="Vidros">
          {openWindows.length ? (
            <Pill tone="warning">Aberto: {openWindows.map((w) => w.label).join(", ")}</Pill>
          ) : (
            <Pill tone="good">Todos fechados</Pill>
          )}
        </Row>
      ) : null}
      {sentryLabel ? (
        <Row label="Modo sentinela">
          <Pill tone={sentryLabel === "Ativo" ? "accent" : "neutral"}>{sentryLabel}</Pill>
        </Row>
      ) : null}
    </Card>
  );
}

function Tire({ label, x, unit, align }: { label: string; x: { v: number | null; warn: boolean }; unit: string; align: "left" | "right" }) {
  return (
    <div className={`rounded-xl p-3 ring-1 ring-inset ${x.warn ? "bg-warning/10 ring-warning/40" : "bg-surface-2 ring-line"} ${align === "right" ? "text-right" : ""}`}>
      <div className="text-xs text-ink-2">{label}</div>
      <div className="tabular mt-0.5 text-2xl font-semibold tracking-tight">
        {fmt(x.v, "", unit === "bar" ? 1 : 0)}
        <span className="ml-1 text-xs font-medium text-ink-2">{unit}</span>
      </div>
      {x.warn ? (
        <div className={`mt-0.5 flex items-center gap-1 text-xs font-medium text-warning ${align === "right" ? "justify-end" : ""}`}>
          <IconAlert size={12} /> Verificar
        </div>
      ) : null}
    </div>
  );
}

function CarTop() {
  return (
    <svg viewBox="0 0 60 120" className="h-full max-h-44 w-14" aria-hidden>
      <rect x="6" y="4" width="48" height="112" rx="20" fill="var(--surface-2)" stroke="var(--border-strong)" strokeWidth="1.5" />
      <path d="M13 34 Q30 26 47 34 L44 50 Q30 46 16 50 Z" fill="var(--surface-3)" />
      <path d="M16 86 Q30 90 44 86 L46 98 Q30 104 14 98 Z" fill="var(--surface-3)" />
      <rect x="1" y="20" width="6" height="16" rx="2" fill="var(--text-tertiary)" />
      <rect x="53" y="20" width="6" height="16" rx="2" fill="var(--text-tertiary)" />
      <rect x="1" y="82" width="6" height="16" rx="2" fill="var(--text-tertiary)" />
      <rect x="53" y="82" width="6" height="16" rx="2" fill="var(--text-tertiary)" />
    </svg>
  );
}

function TiresCard({ rt }: { rt: Json | null }) {
  const unit = tireUnit(rt?.tirePressUnit);
  const tire = (k: string, status: string) => {
    const v = num(rt?.[k]);
    const s = num(rt?.[status], { negativeIsNull: true });
    return { v: v && v > 0 ? v : null, warn: s !== null && s > 0 };
  };
  const t = {
    lf: tire("leftFrontTirepressure", "leftFrontTireStatus"),
    rf: tire("rightFrontTirepressure", "rightFrontTireStatus"),
    lr: tire("leftRearTirepressure", "leftRearTireStatus"),
    rr: tire("rightRearTirepressure", "rightRearTireStatus"),
  };
  const system = num(rt?.tirepressureSystem, { negativeIsNull: true });
  const leak = num(rt?.rapidTireLeak, { negativeIsNull: true });
  return (
    <Card
      title="Pneus"
      icon={<IconTire size={16} />}
      action={system === null ? null : system > 0 || (leak ?? 0) > 0 ? <Pill tone="warning">Alerta TPMS</Pill> : <Pill tone="good">Normal</Pill>}
    >
      <div className="grid flex-1 grid-cols-[1fr_auto_1fr] items-center gap-x-4 gap-y-3">
        <Tire label="Frente esq." x={t.lf} unit={unit} align="left" />
        <div className="row-span-2 flex h-full items-center justify-center">
          <CarTop />
        </div>
        <Tire label="Frente dir." x={t.rf} unit={unit} align="right" />
        <Tire label="Trás esq." x={t.lr} unit={unit} align="left" />
        <Tire label="Trás dir." x={t.rr} unit={unit} align="right" />
      </div>
    </Card>
  );
}

function ClimateCard({ rt }: { rt: Json | null }) {
  const inside = num(rt?.tempInCar);
  const set = num(rt?.mainSettingTempNew);
  const ac = num(rt?.airRunState);
  const seats: [string, string, string][] = [
    ["Banco do condutor", "mainSeatHeatState", "mainSeatVentilationState"],
    ["Banco do passageiro", "copilotSeatHeatState", "copilotSeatVentilationState"],
    ["Banco traseiro esq.", "lrSeatHeatState", "lrSeatVentilationState"],
    ["Banco traseiro dir.", "rrSeatHeatState", "rrSeatVentilationState"],
  ];
  const wheel = steeringHeat(rt?.stearingWheelHeatState ?? rt?.steeringWheelHeatState);
  return (
    <Card
      title="Climatização"
      icon={<IconFan size={16} />}
      action={ac === 1 ? <Pill tone="good">A/C ligado</Pill> : ac === 2 ? <Pill tone="neutral">A/C desligado</Pill> : null}
    >
      <div className="mb-3 grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-surface-2 p-3 ring-1 ring-inset ring-line">
          <Stat icon={<IconThermo size={14} />} label="Interior" value={fmt(inside, "", 0)} unit="°C" size="lg" />
        </div>
        <div className="rounded-xl bg-surface-2 p-3 ring-1 ring-inset ring-line">
          <Stat icon={<IconFan size={14} />} label="Definida" value={fmt(set, "", 0)} unit="°C" size="lg" />
        </div>
      </div>
      {seats.map(([label, h, v]) => {
        const heat = seatLevel(rt?.[h]);
        const vent = seatLevel(rt?.[v]);
        if (!heat && !vent) return null;
        return (
          <Row key={label} label={label}>
            {heat === "Desligado" && vent === "Desligado" ? (
              <span className="text-ink-2">Desligado</span>
            ) : (
              <>
                {heat && heat !== "Desligado" ? `Aquecimento ${heat.toLowerCase()}` : null}
                {heat && heat !== "Desligado" && vent && vent !== "Desligado" ? " · " : null}
                {vent && vent !== "Desligado" ? `Ventilação ${vent.toLowerCase()}` : null}
              </>
            )}
          </Row>
        );
      })}
      {wheel ? <Row label="Volante aquecido">{wheel === "Desligado" ? <span className="text-ink-2">Desligado</span> : wheel}</Row> : null}
    </Card>
  );
}

function SystemsCard({ rt }: { rt: Json | null }) {
  const epb = num(rt?.epb);
  const items = SYSTEMS.map(([label, k]) => ({ label, v: num(rt?.[k], { negativeIsNull: true }) })).filter((i) => i.v !== null);
  const alerts = items.filter((i) => i.v !== 0);
  return (
    <Card
      title="Sistemas e alertas"
      icon={<IconShield size={16} />}
      action={items.length ? alerts.length ? <Pill tone="critical">{alerts.length} com alerta</Pill> : <Pill tone="good">Tudo OK</Pill> : null}
    >
      {items.length ? (
        <ul className="grid gap-x-4 sm:grid-cols-1">
          {[...alerts, ...items.filter((i) => i.v === 0)].map((i) => (
            <li key={i.label} className="flex min-h-10 items-center justify-between gap-3 border-b border-line py-1.5 text-sm last:border-b-0">
              <span className="flex items-center gap-2.5 text-ink-2">
                {i.v === 0 ? (
                  <span className="grid h-5 w-5 place-items-center rounded-full bg-good/15 text-good">
                    <IconCheck size={12} strokeWidth={2.5} />
                  </span>
                ) : (
                  <span className="grid h-5 w-5 place-items-center rounded-full bg-critical/15 text-critical">
                    <IconAlert size={12} strokeWidth={2.25} />
                  </span>
                )}
                <span className={i.v === 0 ? "" : "font-medium text-ink"}>{i.label}</span>
              </span>
              <span className={`text-xs font-medium ${i.v === 0 ? "text-ink-3" : "text-critical"}`}>{i.v === 0 ? "OK" : `Alerta (${i.v})`}</span>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={<IconShield />} title="Sem dados de diagnóstico" />
      )}
      {epb !== null && epb >= 0 ? <Row label="Travão de estacionamento">{epb === 1 ? "Engatado" : "Solto"}</Row> : null}
      {num(rt?.batteryHeatState) ? <Row label="Aquecimento da bateria">Ligado</Row> : null}
      {num(rt?.upgradeStatus, { negativeIsNull: true }) ? <Row label="Atualização de software">Em curso</Row> : null}
    </Card>
  );
}

function ChargingCard({ ch, rt, error }: { ch: Json | null; rt: Json | null; error?: string }) {
  const status = chargeStatus(rt, ch);
  const bookingOn = num(rt?.bookingChargeState) === 1;
  const startH = num(rt?.bookingChargingHour ?? rt?.chargeStartTimeHour, { negativeIsNull: true });
  const startM = num(rt?.bookingChargingMinute ?? rt?.chargeStartTimeMin, { negativeIsNull: true });
  const connected = num(ch?.connectState);
  return (
    <Card
      title="Carregamento"
      icon={<IconPlug size={16} />}
      error={error}
      action={<Pill tone={status === "charging" ? "good" : "neutral"}>{CHARGE_LABEL[status]}</Pill>}
    >
      <Row label="Cabo">{connected === 1 ? "Ligado" : connected === 0 ? "Desligado" : "—"}</Row>
      <Row label="Bateria (módulo de carga)">{fmt(num(ch?.soc, { negativeIsNull: true }), "%")}</Row>
      <Row label="Tempo até carga completa">
        {num(ch?.fullHour, { negativeIsNull: true }) !== null ? `${num(ch?.fullHour)} h ${String(num(ch?.fullMinute) ?? 0).padStart(2, "0")} min` : "—"}
      </Row>
      <Row label="Carga agendada">
        {bookingOn && startH !== null ? `Às ${String(startH).padStart(2, "0")}:${String(startM ?? 0).padStart(2, "0")}` : "Não"}
      </Row>
      <Row label="Atualizado">{fmtDate(ch?.updateTime ?? ch?.time)}</Row>
    </Card>
  );
}

function NotificationsCard({ items, error }: { items: Json[] | null; error?: string }) {
  const sorted = [...(items ?? [])].sort((a, b) => (toDate(b.pushTime)?.getTime() ?? 0) - (toDate(a.pushTime)?.getTime() ?? 0));
  return (
    <Card title="Eventos recentes" icon={<IconBell size={16} />} subtitle="Mensagens por ler da app BYD" error={error}>
      {sorted.length ? (
        <ol className="scroll-thin relative max-h-80 space-y-4 overflow-auto pl-5 before:absolute before:bottom-2 before:left-[5px] before:top-2 before:w-px before:bg-line">
          {sorted.map((m, i) => (
            <li key={String(m.pushId ?? m.messageId ?? i)} className="relative text-sm">
              <span className={`absolute -left-5 top-1.5 h-[11px] w-[11px] rounded-full border-2 border-surface-1 ${i === 0 ? "bg-accent" : "bg-surface-3"}`} />
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium">{str(m.title ?? m.messageTitle) ?? "Mensagem"}</span>
                <span className="tabular shrink-0 text-xs text-ink-3">{timeAgo(m.pushTime)}</span>
              </div>
              <div className="mt-0.5 text-ink-2">{str(m.content ?? m.messageContent) ?? ""}</div>
            </li>
          ))}
        </ol>
      ) : (
        <EmptyState icon={<IconBell />} title="Sem mensagens por ler">
          As mensagens já abertas na app do telemóvel não aparecem aqui.
        </EmptyState>
      )}
    </Card>
  );
}

function MaintenanceCard({ records, error }: { records: Json[] | null; error?: string }) {
  return (
    <Card title="Manutenção" icon={<IconWrench size={16} />} subtitle="Revisões registadas na BYD" error={error}>
      {records && records.length ? (
        <ul className="space-y-2">
          {records.map((r, i) => (
            <li key={String(r.ro_no ?? i)} className="flex items-start gap-3 rounded-xl bg-surface-2 p-3 text-sm ring-1 ring-inset ring-line">
              <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-surface-1 text-ink-2 ring-1 ring-line">
                <IconWrench size={14} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex justify-between gap-2">
                  <span className="font-medium">{fmtDate(r.last_balance_date)}</span>
                  <span className="tabular text-ink-2">{fmt(num(r.total_mileage), "km", 0)}</span>
                </div>
                <div className="truncate text-ink-2">{[str(r.repair_type_code), str(r.shop_name)].filter(Boolean).join(" · ") || "—"}</div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={<IconWrench />} title="Sem revisões registadas" />
      )}
    </Card>
  );
}

function VehicleCard({ vehicle }: { vehicle: Json }) {
  const energy = ({ 0: "Elétrico (BEV)", 1: "Combustão", 2: "Híbrido plug-in (DM-i)" } as Record<number, string>)[Number(vehicle.energyType)];
  return (
    <Card title="Ficha do veículo" icon={<IconCar size={16} />} className="xl:col-span-2">
      <div className="grid gap-x-8 sm:grid-cols-2">
        {str(vehicle.picMainUrl) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={String(vehicle.picMainUrl)} alt="Fotografia do veículo" className="mb-3 w-full rounded-xl object-contain sm:col-span-2" />
        ) : null}
        <div>
          <Row label="Modelo">{str(vehicle.outModelType) ?? str(vehicle.modelName) ?? "—"}</Row>
          <Row label="Marca">{str(vehicle.brandName) ?? "BYD"}</Row>
          <Row label="Matrícula">{str(vehicle.autoPlate) ?? "—"}</Row>
          <Row label="Tipo">{energy ?? "—"}</Row>
        </div>
        <div>
          <Row label="VIN">
            <span className="font-mono text-xs">{String(vehicle.vin)}</span>
          </Row>
          <Row label="Data de compra">{fmtDate(vehicle.autoBoughtTime)}</Row>
          <Row label="Versão T-Box">{str(vehicle.tboxVersion) ?? "—"}</Row>
          <Row label="Conta-quilómetros">{fmt(num(vehicle.totalMileage), "km", 0)}</Row>
        </div>
      </div>
    </Card>
  );
}

/** "próxima em 42 s": when the open page will next ask the car. */
function Countdown({ at }: { at: number | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (at === null) return <span className="text-ink-3">Verificação em pausa</span>;
  const left = Math.max(0, Math.ceil((at - now) / 1000));
  const text = left >= 60 ? `${Math.floor(left / 60)} min ${String(left % 60).padStart(2, "0")} s` : `${left} s`;
  return (
    <span className="tabular-nums text-ink-3" aria-live="off" title="Tempo até à próxima verificação automática">
      Próxima verificação em <span className="font-medium text-ink-2">{text}</span>
    </span>
  );
}
