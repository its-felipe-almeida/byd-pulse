"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { track } from "@/lib/analytics/track";
import type { Json, VehicleOverview } from "@/lib/byd/types";
import { CHARGE_LABEL, bydMinutesLeft, cablePlugged, chargeStatus, normalizeUnit, num, str, tireUnit, toDate } from "@/lib/format";
import { DistributionBar } from "./charts";
import {
  IconAlert,
  IconBell,
  IconCar,
  IconCheck,
  IconFan,
  IconLeaf,
  IconLock,
  IconExternal,
  IconPie,
  IconPin,
  IconPlug,
  IconRefresh,
  IconSearch,
  IconShield,
  IconThermo,
  IconTire,
  IconUnlock,
  IconWrench,
} from "./icons";
import { AdminMark, Card, EmptyState, Pill, Row, Stat, useTick } from "./ui";
import { RawData } from "./raw-data";
import { AppHeader, Footer, VehicleSelect, appOpenInfo, useAdminHint } from "./nav";
import { LiveEvents, LiveToast, announceRead, applyPatch, useLive } from "./live";
import { MapsButton } from "./maps-button";
import { PrivacyToggle } from "./privacy";
import { TripMap } from "./trip-map";
import { Hero, type NextChip, type Summary } from "./hero";
import type { LiveEvent } from "@/lib/live/types";
import { TRAVEL_NOTE } from "@/lib/settings/schema";
import { i18n, problem, type I18n } from "@/lib/i18n";
import { pair, type Pair } from "@/lib/i18n/lang";
import type { HistoryReport, NextReading } from "@/lib/history/types";
import { useI18n } from "./language";

type VehiclesResponse = { vehicles: Json[]; error?: string; loginPausedUntil?: number | null; travelMode?: boolean };

/** The longest wait for something the server already has. */
const ANSWER_MS = 30_000;
/** Reading the car takes longer: up to 45 s for its turn, plus the car. After this, Atualizar can be used again. */
const READ_MS = 180_000;
/**
 * One request per URL at a time: React's development mode runs effects twice
 * on mount, and both runs then share the same answer.
 */
const inflight = new Map<string, Promise<unknown>>();
function getJson<T>(url: string): Promise<T> {
  let p = inflight.get(url) as Promise<T> | undefined;
  if (!p) {
    // A request cut off while the phone slept may never answer: without a limit it would hold back every later one.
    p = fetch(url, { signal: AbortSignal.timeout(ANSWER_MS) }).then((r) => r.json() as Promise<T>);
    inflight.set(url, p);
    void p.finally(() => inflight.delete(url)).catch(() => {});
  }
  return p;
}

type OverviewResponse = VehicleOverview & { cached?: boolean; error?: string };

/** A browser reload reads the car again only if the last reading is at least this old. */
const RELOAD_READ_MS = 10 * 60_000;
// Home decides once per page load whether to read the car; coming back to Home inside the app never does.
let openDecided = false;

/** When an open page looks at the server's copy, counted from the time of an automatic reading. */
const LOOK_AFTER_MS = [20_000, 40_000, 70_000, 110_000, 185_000];

export function Dashboard() {
  const loc = useI18n();
  const { t } = loc;
  const [vehicles, setVehicles] = useState<Json[] | null>(null);
  const [vin, setVin] = useState<string | null>(null);
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | Pair | null>(null);
  const [report, setReport] = useState<HistoryReport | null>(null);
  const [reportKey, setReportKey] = useState(0);
  const [pausedUntil, setPausedUntil] = useState<number | null>(null);
  /** Modo Viagem: only the Atualizar button reads the car. The server refuses anything else. */
  const [travelling, setTravelling] = useState(false);
  const now = useTick();
  const paused = pausedUntil !== null && pausedUntil > now;
  // Measured from the dashboard's last check, not the car's own time (a sleeping car keeps an old one).
  const lastCheck = data ? Math.max(data.readAt ?? data.fetchedAt, data.liveAt ?? 0) : null;
  const stale = now > 0 && !loading && !paused && !travelling && lastCheck !== null && now - lastCheck >= RELOAD_READ_MS;

  const loadVehicles = useCallback(() => {
    setError(null);
    getJson<VehiclesResponse>("/api/vehicles")
      .then((res) => {
        if (res.error) throw new Error(res.error);
        setVehicles(res.vehicles);
        setPausedUntil(res.loginPausedUntil ?? null);
        setTravelling(res.travelMode ?? false);
        const preferred = res.vehicles.find((v) => v.defaultCar) ?? res.vehicles[0];
        setVin(preferred ? String(preferred.vin) : null);
      })
      .catch((e: Error) => {
        track("load_error", { page: "home" });
        setError(problem(e));
      });
  }, []);

  useEffect(() => {
    // Initial vehicle list; the fetch updates state when it resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadVehicles();
  }, [loadVehicles]);

  /**
   * While this page reads the car, the server's own events about that reading
   * (refresh, history, GPS) are not followed by extra requests: the answer
   * already has the data, and the history is read once when it arrives.
   */
  const ownRead = useRef(false);
  const reading = useRef(false);
  const load = useCallback(
    async (force: boolean, manual = false) => {
      if (!vin) return;
      ownRead.current = true;
      reading.current = true;
      setLoading(true);
      setError(null);
      const trigger = manual ? "manual" : "auto";
      try {
        const res = (await (await fetch(`/api/vehicles/${encodeURIComponent(vin)}${force ? `?refresh=1${manual ? "&manual=1" : ""}` : ""}`, { signal: AbortSignal.timeout(READ_MS) })).json()) as OverviewResponse;
        if (res.error) throw new Error(res.error);
        setData(res);
        track("car_refresh", { trigger, result: "success" });
      } catch (e) {
        const timeout = (e as Error).name === "TimeoutError";
        track("car_refresh", { trigger, result: timeout ? "timeout" : "error" });
        setError(timeout ? "O carro não respondeu a tempo." : problem(e));
      } finally {
        setLoading(false);
        reading.current = false;
        setReportKey((k) => k + 1);
        // Late pushes from the same reading still arrive for a moment.
        setTimeout(() => (ownRead.current = false), 5_000);
        announceRead();
      }
    },
    [vin],
  );

  useEffect(() => {
    // Like the official app: opening the page asks the car for fresh data once.
    // After that, only the Atualizar button asks again.
    // A reload, a remount or BYD logins being paused never ask the car again:
    // they only read the server's copy.
    if (!vin || vehicles === null) return;
    // First what the server already has (memory or the last saved reading),
    // so the page is never empty, whatever its age; the car itself is not contacted.
    const pausedNow = pausedUntil !== null && pausedUntil > Date.now();
    // Set by the login page: right after a login the car is always read.
    let afterLogin = false;
    try {
      afterLogin = sessionStorage.getItem("byd-read-on-open") === "1";
      sessionStorage.removeItem("byd-read-on-open");
    } catch {}
    let live = true;
    fetch(`/api/vehicles/${encodeURIComponent(vin)}?peek=1`)
      .then((r) => (r.status === 200 ? (r.json() as Promise<OverviewResponse>) : null))
      .catch(() => null)
      .then((fresh) => {
        if (!live) return;
        const have = fresh && !fresh.error ? fresh : null;
        if (have) setData(have);
        const age = have ? Date.now() - Math.max(have.readAt ?? have.fetchedAt, have.liveAt ?? 0) : Infinity;
        const first = !openDecided;
        openDecided = true;
        if (pausedNow) {
          if (!have)
            setError(
              pair(
                `BYD refused the last login. The dashboard doesn't contact BYD until ${i18n("en").time(pausedUntil ?? 0)}; after that, press Refresh.`,
                `A BYD recusou o último login. O painel não contacta a BYD até às ${i18n("pt").time(pausedUntil ?? 0)}; depois carrega em Atualizar.`,
              ),
            );
          return;
        }
        if (travelling) {
          if (!have) setError(TRAVEL_NOTE);
          return;
        }
        // Felipe's rules: read after a login, on a fresh app open on Home, on a reload of Home when the
        // reading is 10+ min old, or with Atualizar. Moving between pages never reads the car.
        const open = appOpenInfo();
        const onHomeLoad = first && open?.entry === "live";
        if (afterLogin || !have || (onHomeLoad && (open.fresh || age >= RELOAD_READ_MS))) void load(true);
      });
    return () => {
      live = false;
    };
    // Only when the car or the page changes, never on a pause ending.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vin, vehicles === null]);

  // Live updates: merge BYD pushes as they arrive; re-read the server's copy after other events.
  const [toast, setToast] = useState<LiveEvent | null>(null);
  const clearToast = useCallback(() => setToast(null), []);
  const peeking = useRef(false);
  const peek = useCallback(async () => {
    if (!vin || peeking.current) return;
    peeking.current = true;
    try {
      const r = await fetch(`/api/vehicles/${encodeURIComponent(vin)}?peek=1`, { signal: AbortSignal.timeout(ANSWER_MS) });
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
    } finally {
      peeking.current = false;
    }
  }, [vin]);
  const live = useLive(vin, (ev) => {
    if (ev.patch) setData((cur) => (cur ? applyPatch(cur, ev) : cur));
    if (ownRead.current) {
      if (ev.changes.length) setToast(ev);
      return;
    }
    if (!ev.patch && (ev.source === "refresh" || ev.source === "mqtt" || ev.source === "poll")) void peek();
    // Every automatic check, even with nothing new to save, sets the time of the next one.
    if (ev.event === "history" || ev.source === "refresh" || ev.source === "poll") setReportKey((k) => k + 1);
    if (ev.changes.length) setToast(ev);
  });
  // No timer: readings made by the background collector or by another tab
  // arrive through the live connection above (history / refresh events).

  // Trips, charges and past readings for the hero; read from this server, never from the car.
  useEffect(() => {
    // While the page reads the car, wait: the history is read once the reading is saved.
    if (!vin || reading.current) return;
    let live = true;
    getJson<HistoryReport & { error?: string }>(`/api/history/${encodeURIComponent(vin)}`)
      .then((res) => {
        if (live && !res.error) setReport(res);
      })
      .catch(() => {}); // the hero shows its empty states
    return () => {
      live = false;
    };
  }, [vin, reportKey]);

  /**
   * In the cloud nothing tells an open page that an automatic reading ended. When its time passes with the page in
   * view, the page looks at the server's copy a few times and stops as soon as the next time is known, or for good
   * after the last look. Coming back to the page looks once. The car is never asked.
   */
  const nextAt = report ? report.collector.next.at : null;
  useEffect(() => {
    if (nextAt === null) return;
    let looked = false;
    const look = () => {
      if (document.visibilityState !== "visible" || Date.now() < nextAt) return;
      looked = true;
      setReportKey((k) => k + 1);
    };
    const timers = LOOK_AFTER_MS.map((ms) => nextAt + ms - Date.now())
      .filter((wait) => wait > 0 && wait < 2 ** 31)
      .map((wait) => setTimeout(look, wait));
    document.addEventListener("visibilitychange", look);
    return () => {
      timers.forEach(clearTimeout);
      document.removeEventListener("visibilitychange", look);
      // The time changed after a look: the reading ended, so bring what it saw.
      if (looked) {
        void peek();
        announceRead();
      }
    };
  }, [nextAt, peek]);

  // "Todos os dados" is for the administrator: the server decides; the hint only avoids a button that appears late.
  const adminHint = useAdminHint();
  const allData = data ? !!data.allData : adminHint;
  // The search tool opens the raw data list at the bottom with its search field focused.
  const [searches, setSearches] = useState(0);
  const search = () => {
    track("raw_data_open", { from: "search" });
    setSearches((n) => n + 1);
  };
  useEffect(() => {
    if (!searches) return;
    const box = document.getElementById("all-data");
    box?.scrollIntoView();
    box?.querySelector("input")?.focus({ preventScroll: true });
  }, [searches]);

  const noCars = vehicles !== null && !vehicles.length;
  const vehicle = data?.vehicle ?? vehicles?.find((v) => v.vin === vin) ?? null;
  const { time } = loc;
  const name = str(vehicle?.autoAlias) ?? str(vehicle?.outModelType) ?? str(vehicle?.modelName) ?? t("My car", "O meu carro");
  const model = str(vehicle?.outModelType) ?? str(vehicle?.modelName);
  const plate = str(vehicle?.autoPlate);

  return (
    <>
      <AppHeader
        current="live"
        hello={
          plate ? (
            <>
              BYD Pulse · <span className="private-text inline-block">{plate}</span>
            </>
          ) : (
            ["BYD Pulse", model !== name ? model : null].filter(Boolean).join(" · ")
          )
        }
        title={vehicle ? name : t("Your car", "O teu carro")}
      >
        <VehicleSelect vehicles={vehicles} vin={vin} onChange={setVin} />
        {allData ? (
          <button onClick={search} disabled={!data} className="tool disabled:opacity-60" title={t("Search all data", "Pesquisar em todos os dados")} aria-label={t("Search all data", "Pesquisar em todos os dados")}>
            <IconSearch size={21} />
            <AdminMark corner />
          </button>
        ) : null}
        <LiveEvents events={live.events} status={live.status} backlogMax={live.backlogMax} />
        <PrivacyToggle />
        <button
          onClick={() => load(true, true)}
          disabled={loading || !vin || paused}
          title={
            paused
              ? t(`BYD login is paused until ${time(pausedUntil ?? 0)}`, `O login na BYD está em pausa até às ${time(pausedUntil ?? 0)}`)
              : stale
                ? t("The last check is more than 10 minutes old. Press to ask the car for new data.", "A última verificação tem mais de 10 minutos. Carrega para pedir dados novos ao carro.")
                : t("Refresh: asks the car for new data. Each refresh wakes the car up.", "Atualizar: pede dados novos ao carro. Cada atualização acorda o carro.")
          }
          aria-label={loading ? t("Contacting the car", "A contactar o carro") : stale ? t("Refresh: the last check is more than 10 minutes old", "Atualizar: a última verificação tem mais de 10 minutos") : t("Refresh", "Atualizar")}
          className={`tool disabled:cursor-not-allowed ${stale ? "tool-stale" : ""}`}
        >
          <IconRefresh size={21} className={loading ? "animate-spin" : ""} />
        </button>
      </AppHeader>

      {noCars ? null : (
        <Hero
          data={data}
          summary={summarize(data?.realtime ?? null, loc)}
          loading={loading}
          reading={data ? readingTime(data, loc) : null}
          report={report}
          next={report ? nextReading(report.collector.next, now, loc) : null}
          onCheck={() => {
            void peek();
            setReportKey((k) => k + 1);
          }}
          travelling={travelling || report?.collector.next.state === "travel"}
          error={error}
          onRetry={() => (vin ? load(false) : loadVehicles())}
        />
      )}

      <main id="details" className={`page details mx-auto w-full max-w-7xl flex-1 px-4 pb-6 sm:px-6 desk:max-w-none ${noCars ? "page-top pt-8" : "pt-6"}`}>
        {noCars ? (
          <Card>
            <EmptyState icon={<IconCar />} title={t("No vehicle in this account", "Nenhum veículo nesta conta")}>
              {t("Check that you signed in with the same e-mail as in the BYD app and that the car appears there.", "Confirme que o e-mail em BYD_USERNAME é o mesmo da app BYD e que o carro aparece lá.")}
            </EmptyState>
          </Card>
        ) : null}
        {data ? <Overview data={data} searches={searches} /> : null}
      </main>
      <Footer />
      <LiveToast ev={toast} onDone={clearToast} />
    </>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="col-span-full mt-4 text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">{children}</h2>;
}

function Overview({ data, searches }: { data: OverviewResponse; searches: number }) {
  const { t } = useI18n();
  const rt = data.realtime;
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      <SectionTitle>{t("Location and consumption", "Localização e consumo")}</SectionTitle>
      <LocationCard gps={data.gps} last={data.lastGps} error={data.errors.gps} />
      <ConsumptionCard energy={data.energy} rt={rt} error={data.errors.energy} />
      <DistributionCard energy={data.energy} />

      <SectionTitle>{t("Vehicle state", "Estado do veículo")}</SectionTitle>
      <SecurityCard rt={rt} />
      <TiresCard rt={rt} />
      <ClimateCard rt={rt} />
      <SystemsCard rt={rt} admin={!!data.allData} />
      <ChargingCard ch={data.charging} rt={rt} error={data.errors.charging} />
      <NotificationsCard items={data.notifications} error={data.errors.notifications} />

      <SectionTitle>{t("Vehicle", "Veículo")}</SectionTitle>
      <MaintenanceCard records={data.maintenance} error={data.errors.maintenance} />
      <VehicleCard vehicle={data.vehicle} admin={!!data.allData} />
      {data.allData ? (
        <div id="all-data" className="scroll-mt-20 md:col-span-2 xl:col-span-3">
          {/* Each use of the search tool remounts it, already open. */}
          <RawData key={searches} data={data} startOpen={searches > 0} />
        </div>
      ) : null}
    </div>
  );
}

// BYD's codes: doors 1 open, 0 closed; locks 2 locked, 1 unlocked; windows 2 open, 1 closed. Any other says nothing.
const OPEN_DOOR = 1;
const LOCKED = 2;
const UNLOCKED = 1;
const OPEN_WINDOW = 2;
const isDoorState = (v: unknown) => v === 0 || v === 1;
const isLockState = (v: unknown) => v === 1 || v === 2;
const isWindowState = isLockState;
/** Seat and steering wheel heating: 1 is off. */
const isOff = (v: unknown) => Number(v) === 1;

/** Doors, tyres and systems in a few words for the first screen: what is fine, and what needs a look. */
function summarize(rt: Json | null, { t }: I18n): Summary {
  const ok: string[] = [];
  const warnings: string[] = [];
  if (!rt) return { locked: null, ok, warnings };
  const locks = DOORS.map(([, , k]) => rt[k]).filter(isLockState);
  const locked = locks.length ? locks.every((l) => l === LOCKED) : null;
  if (locked === false) warnings.push(t("Unlocked", "Destrancado"));
  const doors = [...DOORS.map(([, k]) => rt[k]), rt.backCover ?? rt.trunkLid, rt.forehold].filter(isDoorState);
  const windows = WINDOWS.map(([, k]) => rt[k]).filter(isWindowState);
  const openings = [...doors, ...windows];
  const openDoors = doors.filter((v) => v === OPEN_DOOR).length;
  const openWindows = windows.filter((v) => v === OPEN_WINDOW).length;
  if (openDoors) warnings.push(openDoors === 1 ? t("1 door open", "1 porta aberta") : t(`${openDoors} doors open`, `${openDoors} portas abertas`));
  if (openWindows) warnings.push(openWindows === 1 ? t("1 window open", "1 vidro aberto") : t(`${openWindows} windows open`, `${openWindows} vidros abertos`));
  if (openings.length && !openDoors && !openWindows) ok.push(t("doors and windows closed", "portas e vidros fechados"));
  const tpms = num(rt.tirepressureSystem, { negativeIsNull: true });
  if (tpms !== null) (tpms > 0 ? warnings : ok).push(tpms > 0 ? t("Tyre alert", "Alerta nos pneus") : t("no tyre alerts", "pneus sem alertas"));
  const systems = SYSTEMS.filter(([, k]) => k !== "tirepressureSystem").map(([, k]) => num(rt[k], { negativeIsNull: true })).filter((v) => v !== null);
  const alerts = systems.filter((v) => v > 0).length;
  if (alerts) warnings.push(t(`${alerts} system ${alerts === 1 ? "alert" : "alerts"}`, `${alerts} ${alerts === 1 ? "alerta" : "alertas"} de sistema`));
  else if (systems.length) ok.push(t("no system alerts", "sistemas sem alertas"));
  if (ok.length) ok[0] = ok[0][0].toUpperCase() + ok[0].slice(1);
  return { locked, ok, warnings };
}

function ConsumptionCard({ energy, rt, error }: { energy: Json | null; rt: Json | null; error?: string }) {
  const { fmt, t } = useI18n();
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
      title={t("Consumption", "Consumo")}
      icon={<IconLeaf size={16} />}
      subtitle={t("Averages worked out by BYD", "Médias calculadas pela BYD")}
      error={error}
      className="md:col-span-2"
      action={
        <Link href="/history" className="text-xs font-semibold text-accent hover:underline pointer-coarse:py-2">
          {t("See by trip →", "Ver por viagem →")}
        </Link>
      }
    >
      <div className="grid gap-6 sm:grid-cols-[1fr_1.1fr] sm:items-center">
        <div className="grid grid-cols-2 gap-4">
          <Stat label={t("Overall average", "Média geral")} value={fmt(lifetime)} unit={unit} size="lg" />
          <Stat label={t("Last 50 km", "Últimos 50 km")} value={fmt(last50)} unit={normalizeUnit(near.evUnit) || "kWh/100km"} size="lg" />
          <Stat label={t("Energy in the last 50 km", "Energia nos últimos 50 km")} value={fmt(num(near.evConsumption))} unit={normalizeUnit(near.evValueUnit) || "kWh"} />
          {oil !== null ? <Stat label={t("Average fuel use", "Média de combustível")} value={fmt(oil)} unit={normalizeUnit(cum.oilUnit)} /> : null}
        </div>
        {lifetime !== null && last50 !== null ? (
          <div className="rounded-xl bg-surface-2 p-4">
            {[
              { label: t("Last 50 km", "Últimos 50 km"), v: last50, color: "var(--series-1)" },
              { label: t("Overall average", "Média geral"), v: lifetime, color: "var(--axis)" },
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
                <span>
                  {t("In the last 50 km you used", "Nos últimos 50 km gastou")}{" "}
                  <span className="font-semibold text-ink">
                    {fmt(Math.abs(delta), "%", 0)} {delta < 0 ? t("less", "menos") : t("more", "mais")}
                  </span>{" "}
                  {t("than your average.", "do que a sua média.")}
                </span>
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </Card>
  );
}

function LocationCard({ gps, last, error }: { gps: Json | null; last?: OverviewResponse["lastGps"]; error?: string }) {
  const { t, timeAgo, fmtDate } = useI18n();
  const nowLat = num(gps?.latitude);
  const nowLon = num(gps?.longitude);
  const current = nowLat !== null && nowLon !== null && !(nowLat === 0 && nowLon === 0);
  // Without a position in this reading, the last one stored, always with its time.
  const old = current ? null : (last ?? null);
  const lat = old ? old.lat : nowLat;
  const lon = old ? old.lon : nowLon;
  const valid = lat !== null && lon !== null && (current || old !== null);
  return (
    <Card
      title={t("Location", "Localização")}
      icon={<IconPin size={16} />}
      className="md:col-span-2 xl:col-span-1"
      subtitle={old ? `${t("Last known location", "Última localização conhecida")} · ${timeAgo(old.t)}` : current ? `GPS ${timeAgo(gps?.gpsTimeStamp ?? gps?.time)}` : undefined}
      error={error}
      action={
        valid ? (
          <MapsButton
            from="location"
            url={`https://www.google.com/maps?q=${lat},${lon}`}
            className="private-hide inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-accent ring-1 ring-inset ring-line transition hover:bg-surface-2"
          >
            Google Maps <IconExternal size={12} />
          </MapsButton>
        ) : null
      }
    >
      {valid ? (
        <div className="flex flex-1 flex-col">
          {old ? (
            <p className="mb-3 flex items-start gap-1.5 text-xs leading-snug text-ink-2">
              <IconAlert size={14} className="mt-px shrink-0 text-warning" />
              <span>
                {t("The car didn't send its current position. This one was recorded on", "O carro não enviou a posição atual. Esta foi registada em")}{" "}
                <span className="font-semibold text-ink">{fmtDate(old.t)}</span>.
              </span>
            </p>
          ) : null}
          <div className="private-text">
            <TripMap points={[{ lat, lon }]} height={210} />
          </div>
          <div className="private-text tabular mt-3 font-mono text-xs text-ink-3">
            {lat.toFixed(5)}, {lon.toFixed(5)}
          </div>
        </div>
      ) : (
        <EmptyState icon={<IconPin />} title={t("Location unavailable", "Localização indisponível")}>
          {t("The car hasn't sent its GPS position yet.", "O carro ainda não enviou a posição GPS.")}
        </EmptyState>
      )}
    </Card>
  );
}

function DistributionCard({ energy }: { energy: Json | null }) {
  const { t } = useI18n();
  const near = (energy?.nearestEnergyConsumption ?? {}) as Json;
  const parts = [
    { label: t("Driving", "Tração"), value: num(near.driveDistribution) ?? 0 },
    { label: t("Climate", "Climatização"), value: num(near.airDistribution) ?? 0 },
    { label: t("Electronics", "Eletrónica"), value: num(near.electDistribution) ?? 0 },
    { label: t("Other", "Outros"), value: num(near.otherDistribution) ?? 0 },
  ];
  return (
    <Card title={t("Where the energy went", "Para onde foi a energia")} icon={<IconPie size={16} />} subtitle={t("Last 50 km", "Últimos 50 km")} className="md:col-span-2 xl:col-span-3">
      <DistributionBar parts={parts} />
    </Card>
  );
}

const DOORS: [Pair, string, string][] = [
  [pair("Front left", "Frente esq."), "leftFrontDoor", "leftFrontDoorLock"],
  [pair("Front right", "Frente dir."), "rightFrontDoor", "rightFrontDoorLock"],
  [pair("Rear left", "Trás esq."), "leftRearDoor", "leftRearDoorLock"],
  [pair("Rear right", "Trás dir."), "rightRearDoor", "rightRearDoorLock"],
];
const WINDOWS: [Pair, string][] = [
  [pair("front left", "frente esq."), "leftFrontWindow"],
  [pair("front right", "frente dir."), "rightFrontWindow"],
  [pair("rear left", "trás esq."), "leftRearWindow"],
  [pair("rear right", "trás dir."), "rightRearWindow"],
  [pair("sunroof", "teto de abrir"), "skylight"],
];
const SYSTEMS: [Pair, string][] = [
  [pair("Drive system", "Sistema de propulsão"), "powerSystem"],
  [pair("ABS brakes", "Travões ABS"), "abs"],
  [pair("Stability control (ESP)", "Controlo de estabilidade (ESP)"), "esp"],
  [pair("Power steering (EPS)", "Direção assistida (EPS)"), "eps"],
  [pair("Airbags (SRS)", "Airbags (SRS)"), "srs"],
  [pair("Service needed (SVS)", "Revisão necessária (SVS)"), "svs"],
  [pair("Coolant temperature", "Temperatura do arrefecimento"), "ect"],
  [pair("Tyre pressure", "Pressão dos pneus"), "tirepressureSystem"],
];

function SecurityCard({ rt }: { rt: Json | null }) {
  const loc = useI18n();
  const { t } = loc;
  const locks = DOORS.map(([, , l]) => rt?.[l]).filter(isLockState);
  const allLocked = locks.length > 0 && locks.every((l) => l === LOCKED);
  const trunk = rt?.backCover ?? rt?.trunkLid;
  const hood = rt?.forehold;
  const sentryLabel = loc.sentry(rt?.sentryStatus);
  const windows = WINDOWS.map(([label, k]) => ({ label, state: rt?.[k] })).filter((w) => isWindowState(w.state));
  const openWindows = windows.filter((w) => w.state === OPEN_WINDOW);
  return (
    <Card
      title={t("Doors and locks", "Portas e fechos")}
      icon={allLocked ? <IconLock size={16} /> : <IconUnlock size={16} />}
      action={locks.length ? allLocked ? <Pill tone="good">{t("Locked", "Trancado")}</Pill> : <Pill tone="warning">{t("Unlocked", "Destrancado")}</Pill> : null}
    >
      <div className="mb-3 grid grid-cols-2 gap-2">
        {DOORS.map(([label, d, l]) => {
          const door = loc.door(rt?.[d]);
          const lock = rt?.[l];
          const bad = rt?.[d] === OPEN_DOOR || lock === UNLOCKED;
          return (
            <div key={d} className={`rounded-xl p-3 ring-1 ring-inset ${bad ? "bg-warning/10 ring-warning/30" : "bg-surface-2 ring-line"}`}>
              <div className="text-xs text-ink-2">{t(label)}</div>
              <div className="mt-1 flex items-center gap-1.5 text-sm font-medium">
                {lock === UNLOCKED ? <IconUnlock size={14} className="text-warning" /> : lock === LOCKED ? <IconLock size={14} className="text-good" /> : null}
                {door ?? "—"}
              </div>
            </div>
          );
        })}
      </div>
      <Row label={t("Boot", "Porta-bagagens")}>
        <Pill tone={trunk === OPEN_DOOR ? "warning" : isDoorState(trunk) ? "good" : "neutral"}>{loc.door(trunk) ?? "—"}</Pill>
      </Row>
      <Row label={t("Bonnet", "Capô")}>
        <Pill tone={hood === OPEN_DOOR ? "warning" : isDoorState(hood) ? "good" : "neutral"}>{loc.door(hood) ?? "—"}</Pill>
      </Row>
      {windows.length ? (
        <Row label={t("Windows", "Vidros")}>
          {openWindows.length ? (
            <Pill tone="warning">{t("Open:", "Aberto:")} {openWindows.map((w) => t(w.label)).join(", ")}</Pill>
          ) : (
            <Pill tone="good">{t("All closed", "Todos fechados")}</Pill>
          )}
        </Row>
      ) : null}
      {sentryLabel ? (
        <Row label={t("Sentry mode", "Modo sentinela")}>
          <Pill tone={num(rt?.sentryStatus) === 2 ? "accent" : "neutral"}>{sentryLabel}</Pill>
        </Row>
      ) : null}
    </Card>
  );
}

function Tire({ label, x, unit, align }: { label: string; x: { v: number | null; warn: boolean }; unit: string; align: "left" | "right" }) {
  const { fmt, t } = useI18n();
  return (
    <div className={`rounded-xl p-3 ring-1 ring-inset ${x.warn ? "bg-warning/10 ring-warning/40" : "bg-surface-2 ring-line"} ${align === "right" ? "text-right" : ""}`}>
      <div className="text-xs text-ink-2">{label}</div>
      <div className="tabular mt-0.5 text-2xl font-semibold tracking-tight">
        {fmt(x.v, "", unit === "bar" ? 1 : 0)}
        <span className="ml-1 text-xs font-medium text-ink-2">{unit}</span>
      </div>
      {x.warn ? (
        <div className={`mt-0.5 flex items-center gap-1 text-xs font-medium text-warning ${align === "right" ? "justify-end" : ""}`}>
          <IconAlert size={12} /> {t("Check", "Verificar")}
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
  const { t } = useI18n();
  const unit = tireUnit(rt?.tirePressUnit);
  const tire = (k: string, status: string) => {
    const v = num(rt?.[k]);
    const s = num(rt?.[status], { negativeIsNull: true });
    return { v: v && v > 0 ? v : null, warn: s !== null && s > 0 };
  };
  const tires = {
    lf: tire("leftFrontTirepressure", "leftFrontTireStatus"),
    rf: tire("rightFrontTirepressure", "rightFrontTireStatus"),
    lr: tire("leftRearTirepressure", "leftRearTireStatus"),
    rr: tire("rightRearTirepressure", "rightRearTireStatus"),
  };
  const system = num(rt?.tirepressureSystem, { negativeIsNull: true });
  const leak = num(rt?.rapidTireLeak, { negativeIsNull: true });
  return (
    <Card
      title={t("Tyres", "Pneus")}
      icon={<IconTire size={16} />}
      action={system === null ? null : system > 0 || (leak ?? 0) > 0 ? <Pill tone="warning">{t("TPMS alert", "Alerta TPMS")}</Pill> : <Pill tone="good">{t("Normal", "Normal")}</Pill>}
    >
      <div className="grid flex-1 grid-cols-[1fr_auto_1fr] items-center gap-x-4 gap-y-3">
        <Tire label={t("Front left", "Frente esq.")} x={tires.lf} unit={unit} align="left" />
        <div className="row-span-2 flex h-full items-center justify-center">
          <CarTop />
        </div>
        <Tire label={t("Front right", "Frente dir.")} x={tires.rf} unit={unit} align="right" />
        <Tire label={t("Rear left", "Trás esq.")} x={tires.lr} unit={unit} align="left" />
        <Tire label={t("Rear right", "Trás dir.")} x={tires.rr} unit={unit} align="right" />
      </div>
    </Card>
  );
}

function ClimateCard({ rt }: { rt: Json | null }) {
  const loc = useI18n();
  const { fmt, t } = loc;
  const inside = num(rt?.tempInCar);
  const set = num(rt?.mainSettingTempNew);
  const ac = num(rt?.airRunState);
  const seats: [string, string, string][] = [
    [t("Driver's seat", "Banco do condutor"), "mainSeatHeatState", "mainSeatVentilationState"],
    [t("Passenger's seat", "Banco do passageiro"), "copilotSeatHeatState", "copilotSeatVentilationState"],
    [t("Rear left seat", "Banco traseiro esq."), "lrSeatHeatState", "lrSeatVentilationState"],
    [t("Rear right seat", "Banco traseiro dir."), "rrSeatHeatState", "rrSeatVentilationState"],
  ];
  const wheelState = rt?.stearingWheelHeatState ?? rt?.steeringWheelHeatState;
  const wheel = loc.steeringHeat(wheelState);
  return (
    <Card
      title={t("Climate", "Climatização")}
      icon={<IconFan size={16} />}
      action={ac === 1 ? <Pill tone="good">{t("A/C on", "A/C ligado")}</Pill> : ac === 2 ? <Pill tone="neutral">{t("A/C off", "A/C desligado")}</Pill> : null}
    >
      <div className="mb-3 grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-surface-2 p-3 ring-1 ring-inset ring-line">
          <Stat icon={<IconThermo size={14} />} label={t("Cabin", "Interior")} value={fmt(inside, "", 0)} unit="°C" size="lg" />
        </div>
        <div className="rounded-xl bg-surface-2 p-3 ring-1 ring-inset ring-line">
          <Stat icon={<IconFan size={14} />} label={t("Set to", "Definida")} value={fmt(set, "", 0)} unit="°C" size="lg" />
        </div>
      </div>
      {seats.map(([label, h, v]) => {
        const heat = loc.seatLevel(rt?.[h]);
        const vent = loc.seatLevel(rt?.[v]);
        if (!heat && !vent) return null;
        const on = [
          heat && !isOff(rt?.[h]) ? t(`Heating ${heat.toLowerCase()}`, `Aquecimento ${heat.toLowerCase()}`) : null,
          vent && !isOff(rt?.[v]) ? t(`Ventilation ${vent.toLowerCase()}`, `Ventilação ${vent.toLowerCase()}`) : null,
        ].filter(Boolean);
        return (
          <Row key={h} label={label}>
            {on.length ? on.join(" · ") : <span className="text-ink-2">{t("Off", "Desligado")}</span>}
          </Row>
        );
      })}
      {wheel ? <Row label={t("Heated steering wheel", "Volante aquecido")}>{isOff(wheelState) ? <span className="text-ink-2">{wheel}</span> : wheel}</Row> : null}
    </Card>
  );
}

function SystemsCard({ rt, admin }: { rt: Json | null; admin: boolean }) {
  const { t } = useI18n();
  const epb = num(rt?.epb);
  const items = SYSTEMS.map(([label, k]) => ({ label: t(label), v: num(rt?.[k], { negativeIsNull: true }) })).filter((i) => i.v !== null);
  const alerts = items.filter((i) => i.v !== 0);
  return (
    <Card
      title={t("Systems and alerts", "Sistemas e alertas")}
      icon={<IconShield size={16} />}
      action={items.length ? alerts.length ? <Pill tone="critical">{t(alerts.length === 1 ? "1 alert" : `${alerts.length} alerts`, `${alerts.length} com alerta`)}</Pill> : <Pill tone="good">{t("All OK", "Tudo OK")}</Pill> : null}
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
              <span className={`text-xs font-medium ${i.v === 0 ? "text-ink-3" : "text-critical"}`}>{i.v === 0 ? "OK" : admin ? <span className="inline-flex items-center gap-1.5">{t(`Alert (${i.v})`, `Alerta (${i.v})`)} <AdminMark /></span> : t("Alert", "Alerta")}</span>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={<IconShield />} title={t("No diagnostic data", "Sem dados de diagnóstico")} />
      )}
      {epb !== null && epb >= 0 ? <Row label={t("Parking brake", "Travão de estacionamento")}>{epb === 1 ? t("Engaged", "Engatado") : t("Released", "Solto")}</Row> : null}
      {num(rt?.batteryHeatState) ? <Row label={t("Battery heating", "Aquecimento da bateria")}>{t("On", "Ligado")}</Row> : null}
      {num(rt?.upgradeStatus, { negativeIsNull: true }) ? <Row label={t("Software update", "Atualização de software")}>{t("In progress", "Em curso")}</Row> : null}
    </Card>
  );
}

function ChargingCard({ ch, rt, error }: { ch: Json | null; rt: Json | null; error?: string }) {
  const { fmt, fmtDate, t } = useI18n();
  const status = chargeStatus(rt, ch);
  const bookingOn = num(rt?.bookingChargeState) === 1;
  const startH = num(rt?.bookingChargingHour ?? rt?.chargeStartTimeHour, { negativeIsNull: true });
  const startM = num(rt?.bookingChargingMinute ?? rt?.chargeStartTimeMin, { negativeIsNull: true });
  const plugged = cablePlugged(rt, ch);
  const left = bydMinutesLeft(rt, ch);
  return (
    <Card
      title={t("Charging", "Carregamento")}
      icon={<IconPlug size={16} />}
      error={error}
      action={<Pill tone={status === "charging" ? "good" : "neutral"}>{t(CHARGE_LABEL[status])}</Pill>}
    >
      <Row label={t("Cable", "Cabo")}>{plugged === true ? t("On", "Ligado") : plugged === false ? t("Off", "Desligado") : "—"}</Row>
      <Row label={t("Battery (charging module)", "Bateria (módulo de carga)")}>{fmt(num(ch?.soc, { negativeIsNull: true }), "%")}</Row>
      <Row label={t("Time to full charge (BYD)", "Tempo até carga completa (BYD)")}>
        {status === "charging" && left !== null ? `${Math.floor(left / 60)} h ${String(left % 60).padStart(2, "0")} min` : "—"}
      </Row>
      <Row label={t("Scheduled charge", "Carga agendada")}>
        {bookingOn && startH !== null ? t(`At ${String(startH).padStart(2, "0")}:${String(startM ?? 0).padStart(2, "0")}`, `Às ${String(startH).padStart(2, "0")}:${String(startM ?? 0).padStart(2, "0")}`) : t("No", "Não")}
      </Row>
      <Row label={t("Updated", "Atualizado")}>{fmtDate(ch?.updateTime ?? ch?.time)}</Row>
    </Card>
  );
}

function NotificationsCard({ items, error }: { items: Json[] | null; error?: string }) {
  const { t, timeAgo } = useI18n();
  const sorted = [...(items ?? [])].sort((a, b) => (toDate(b.pushTime)?.getTime() ?? 0) - (toDate(a.pushTime)?.getTime() ?? 0));
  return (
    <Card title={t("Recent events", "Eventos recentes")} icon={<IconBell size={16} />} subtitle={t("Unread messages from the BYD app", "Mensagens por ler da app BYD")} error={error}>
      {sorted.length ? (
        <ol className="scroll-thin relative max-h-80 space-y-4 overflow-auto pl-5 before:absolute before:bottom-2 before:left-[5px] before:top-2 before:w-px before:bg-line">
          {sorted.map((m, i) => (
            <li key={String(m.pushId ?? m.messageId ?? i)} className="relative text-sm">
              <span className={`absolute -left-5 top-1.5 h-[11px] w-[11px] rounded-full border-2 border-[#24343d] ${i === 0 ? "bg-accent" : "bg-surface-3"}`} />
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium">{str(m.title ?? m.messageTitle) ?? t("Message", "Mensagem")}</span>
                <span className="tabular shrink-0 text-xs text-ink-3">{timeAgo(m.pushTime)}</span>
              </div>
              <div className="mt-0.5 text-ink-2">{str(m.content ?? m.messageContent) ?? ""}</div>
            </li>
          ))}
        </ol>
      ) : (
        <EmptyState icon={<IconBell />} title={t("No unread messages", "Sem mensagens por ler")}>
          {t("Messages already opened in the phone's app don't appear here.", "As mensagens já abertas na app do telemóvel não aparecem aqui.")}
        </EmptyState>
      )}
    </Card>
  );
}

function MaintenanceCard({ records, error }: { records: Json[] | null; error?: string }) {
  const { fmt, fmtDate, t } = useI18n();
  return (
    <Card title={t("Maintenance", "Manutenção")} icon={<IconWrench size={16} />} subtitle={t("Services recorded by BYD", "Revisões registadas na BYD")} error={error}>
      {records && records.length ? (
        <ul className="space-y-2">
          {records.map((r, i) => (
            <li key={String(r.ro_no ?? i)} className="flex items-start gap-3 rounded-xl bg-surface-2 p-3 text-sm ring-1 ring-inset ring-line">
              <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-surface-2 text-ink-2">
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
        <EmptyState icon={<IconWrench />} title={t("No services recorded", "Sem revisões registadas")} />
      )}
    </Card>
  );
}

function VehicleCard({ vehicle, admin }: { vehicle: Json; admin: boolean }) {
  const { fmt, fmtDate, t } = useI18n();
  const energy = ({ 0: t("Electric (BEV)", "Elétrico (BEV)"), 1: t("Combustion", "Combustão"), 2: t("Plug-in hybrid (DM-i)", "Híbrido plug-in (DM-i)") } as Record<number, string>)[Number(vehicle.energyType)];
  return (
    <Card title={t("Vehicle details", "Ficha do veículo")} icon={<IconCar size={16} />} className="xl:col-span-2">
      <div className="grid gap-x-8 sm:grid-cols-2">
        {str(vehicle.picMainUrl) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={String(vehicle.picMainUrl)} alt={t("Photo of the vehicle", "Fotografia do veículo")} className="mb-3 w-full rounded-xl object-contain sm:col-span-2" />
        ) : null}
        <div>
          <Row label={t("Model", "Modelo")}>{str(vehicle.outModelType) ?? str(vehicle.modelName) ?? "—"}</Row>
          <Row label={t("Brand", "Marca")}>{str(vehicle.brandName) ?? "BYD"}</Row>
          <Row label={t("Number plate", "Matrícula")}>
            <span className="private-text">{str(vehicle.autoPlate) ?? "—"}</span>
          </Row>
          <Row label={t("Type", "Tipo")}>{energy ?? "—"}</Row>
        </div>
        <div>
          <Row label={t("VIN", "VIN")}>
            <span className="private-text font-mono text-xs">{String(vehicle.vin)}</span>
          </Row>
          <Row label={t("Purchase date", "Data de compra")}>
            <span className="private-text">{fmtDate(vehicle.autoBoughtTime)}</span>
          </Row>
          {admin ? (
            <Row label={t("T-Box version", "Versão T-Box")}>
              <span className="inline-flex items-center gap-1.5">
                {str(vehicle.tboxVersion) ?? "—"} <AdminMark />
              </span>
            </Row>
          ) : null}
          <Row label={t("Odometer", "Conta-quilómetros")}>{fmt(num(vehicle.totalMileage), "km", 0)}</Row>
        </div>
      </div>
    </Card>
  );
}

const clockFor = (loc: I18n) => (at: number, seconds = true): string => {
  const d = new Date(at);
  const clock = seconds ? loc.seconds(at) : loc.time(at);
  const today = new Date().toDateString() === d.toDateString();
  return today ? clock : `${loc.date(at, { day: "2-digit", month: "2-digit" })}, ${clock}`;
};

/**
 * When the dashboard last asked the car, and, if older, when the car itself produced the data.
 * A parked, sleeping car often answers with its last report, so the two can differ by minutes.
 */
function readingTime(data: OverviewResponse, loc: I18n): string {
  const { t } = loc;
  const clockOf = clockFor(loc);
  const raw = Number(data.realtime?.time);
  const car0 = Number.isFinite(raw) && raw > 0 ? (raw < 1e12 ? raw * 1000 : raw) : null;
  const car = Math.max(car0 ?? 0, data.liveAt ?? 0) || null;
  const checked = data.saved ? null : (data.readAt ?? data.fetchedAt);
  if (!checked) return t(`Car data from ${clockOf(car ?? data.fetchedAt)}`, `Dados do carro das ${clockOf(car ?? data.fetchedAt)}`);
  if (car && checked - car > 90_000) return t(`Checked at ${clockOf(checked)} · car data from ${clockOf(car, false)}`, `Verificado às ${clockOf(checked)} · dados do carro das ${clockOf(car, false)}`);
  return t(`Last reading at ${clockOf(Math.max(checked, car ?? 0))}`, `Última leitura às ${clockOf(Math.max(checked, car ?? 0))}`);
}

/** The server stops counting a cron call as still reading after 3 minutes; the last look comes just after that. */
const READING_MS = 200_000;

/**
 * When the car is read by itself again. When that time passes the page looks at the server's copy a few times
 * (LOOK_AFTER_MS); if the reading still did not show up, it offers to look again (never at the car).
 */
function nextReading(next: NextReading, now: number, loc: I18n): NextChip | null {
  const { t } = loc;
  const clockOf = clockFor(loc);
  if (!now) return null;
  if (next.state === "travel") return null; // the hero has its own notice
  if (next.state === "off") return { text: t("Automatic reading off", "Leitura automática desligada") };
  if (next.state === "paused") return { text: t("Automatic reading paused", "Leitura automática em pausa"), warning: true };
  if (next.state === "stopped" || next.at === null) return { text: t("Automatic reading stopped", "Leitura automática parada"), warning: true };
  if (next.at > now) return { text: t(`Next reading ≈ ${clockOf(next.at, false)}`, `Próxima leitura ≈ ${clockOf(next.at, false)}`) };
  if (now - next.at < READING_MS) return { text: t("Automatic reading in progress", "Leitura automática em curso") };
  return { text: t(`See the reading from ${clockOf(next.at, false)}`, `Ver a leitura das ${clockOf(next.at, false)}`), check: true };
}
