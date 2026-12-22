"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import type { Json, VehicleOverview } from "@/lib/byd/types";
import type { HistoryReport, PeriodStats } from "@/lib/history/types";
import { CHARGE_LABEL, chargeStatus, fmt, fmtDate, num, powerGear, str, timeAgo, toDate } from "@/lib/format";
import { useWidth } from "./charts";
import { IconAlert, IconBolt, IconCheck, IconClock, IconExternal, IconGauge, IconLeaf, IconOdometer, IconPlug, IconRefresh, IconRoute, IconSearch, IconThermo } from "./icons";
import { TripMap } from "./trip-map";
import { Notice, type Tone } from "./ui";

export type Glance = { label: string; tone: Tone; icon?: ReactNode };

const MONO = "font-mono font-medium uppercase tracking-[0.06em]";
const delay = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

/** The numbers the hero shows, read from the raw BYD payloads. */
function readState(data: VehicleOverview | null) {
  const rt = data?.realtime ?? null;
  const ch = data?.charging ?? null;
  const pos = { negativeIsNull: true };
  const status = chargeStatus(rt, ch);
  const charging = status === "charging";
  const rate = num(rt?.rate);
  const fullH = num(ch?.fullHour ?? rt?.fullHour, pos);
  const fullM = num(ch?.fullMinute ?? rt?.fullMinute, pos);
  const minsLeft = fullH !== null || fullM !== null ? (fullH ?? 0) * 60 + (fullM ?? 0) : null;
  const near = (data?.energy?.nearestEnergyConsumption ?? {}) as Json;
  return {
    status,
    charging,
    soc: num(rt?.elecPercent, pos) ?? num(ch?.soc, pos) ?? num(rt?.powerBattery, pos),
    range: num(rt?.enduranceMileage, pos) ?? num(rt?.evEndurance, pos),
    fuelRange: num(rt?.oilEndurance, pos),
    fuelPct: num(rt?.oilPercent, pos),
    odometer: num(rt?.totalMileage) ?? num(data?.vehicle.totalMileage),
    online: rt ? num(rt.onlineState) : null,
    power: charging ? (num(ch?.chargePower ?? rt?.chargePower) ?? (rate !== null && rate > -999 ? Math.abs(rate) : null)) : null,
    powerUnit: str(ch?.chargePowerUnit ?? rt?.chargePowerUnit) ?? "kW",
    minsLeft,
    doneAt: data && charging && minsLeft ? data.fetchedAt + minsLeft * 60_000 : null,
    last50: num(near.avgEvConsumption) ?? num(rt?.recent50kmEnergy) ?? num(rt?.nearestEnergyConsumption),
    inside: num(rt?.tempInCar),
    speed: num(rt?.speed),
    gear: powerGear(rt?.powerGear),
  };
}

/** Top of the "Agora" page: the car's current state over the valley scene. */
export function Hero({
  data,
  name,
  crumbs,
  glance,
  loading,
  reading,
  report,
  notice,
  onSearch,
}: {
  data: VehicleOverview | null;
  name: string | null;
  crumbs: string[];
  glance: Glance[];
  loading: boolean;
  reading: string | null;
  report: HistoryReport | null;
  notice?: ReactNode;
  onSearch: (query: string) => void;
}) {
  const s = readState(data);
  const chips: Glance[] = data
    ? [
        {
          label: `${CHARGE_LABEL[s.status]}${s.power !== null ? ` · ${fmt(s.power, s.powerUnit)}` : ""}`,
          tone: s.charging ? "good" : "neutral",
          icon: s.charging ? <IconBolt size={13} /> : <IconPlug size={13} />,
        },
        ...glance,
      ]
    : [];

  return (
    <section aria-label="Estado atual do carro" className="relative -mt-14 pt-14 sm:-mt-16 sm:pt-16 xl:min-h-svh">
      <Scene />
      <div className="relative mx-auto grid w-full max-w-[1760px] grid-cols-1 gap-2.5 px-3 pb-3.5 pt-4 md:grid-cols-2 xl:min-h-[calc(100svh-4rem)] xl:grid-cols-[minmax(0,1fr)_minmax(0,0.94fr)_minmax(0,1.08fr)_303px] xl:grid-rows-[1fr_auto_215px]">
        <header className="flex min-h-[calc(62svh-6rem)] min-w-0 flex-col items-start md:col-span-2 xl:col-span-3 xl:min-h-0">
          <p className="hero-shade enter enter-fade px-1 font-mono text-[12.6px] font-medium leading-relaxed text-white" style={delay(250)}>
            {crumbs.map((c) => (
              <span key={c}>{c} / </span>
            ))}
            {reading ? (
              <span className="tabular whitespace-nowrap">
                Leitura {reading}
                {loading ? " · a atualizar…" : ""}
              </span>
            ) : null}
          </p>
          <h1
            className="hero-shade enter enter-title line-clamp-2 max-w-full break-words px-1 pb-[0.12em] text-[clamp(46px,6.6vw,96px)] font-light leading-none tracking-[-0.045em] text-white"
            style={delay(300)}
          >
            {name ?? "BYD Pulse"}
          </h1>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {chips.map((c, i) => (
              <li
                key={c.label}
                className={`${MONO} enter enter-up flex min-h-8 items-center gap-2 rounded-[9px] bg-[rgba(248,232,205,0.92)] py-1 pl-2 pr-3 text-[12.5px] leading-tight text-sun-ink`}
                style={delay(650 + i * 70)}
              >
                <ChipIcon chip={c} />
                {c.label}
              </li>
            ))}
          </ul>
          {notice ? <div className="mt-3 w-full max-w-2xl rounded-xl bg-glass [&>*]:mb-0">{notice}</div> : null}
        </header>

        <StatusCard data={data} loading={loading} online={s.online} onSearch={onSearch} />
        <MapCard gps={data?.gps ?? null} error={data?.errors.gps} report={report} pending={!data} />
        <PhotoCard vehicle={data?.vehicle ?? null} report={report} />
        <TrendCard data={data} report={report} soc={s.soc} doneAt={s.doneAt} />

        <div className="flex flex-col gap-2.5 md:col-span-2 md:flex-row xl:col-span-1 xl:col-start-4 xl:row-span-3 xl:row-start-1 xl:flex-col">
          <BatteryCard s={s} error={data?.errors.realtime} />
          <GlassCard label="Viatura" className="enter-side flex flex-1 flex-col gap-2 p-[9px] pt-10" d={640}>
            <Figure icon={<IconRoute size={20} />} caption="Autonomia" value={fmt(s.range, "", 0)} unit="km" />
            <Figure icon={<IconOdometer size={20} />} caption="Quilómetros" value={fmt(s.odometer, "", 0)} unit="km" />
            {s.fuelRange !== null || s.fuelPct !== null ? (
              <Figure icon={<IconGauge size={20} />} caption={s.fuelPct !== null ? `Depósito ${fmt(s.fuelPct, "%")}` : "Combustível"} value={fmt(s.fuelRange, "", 0)} unit="km" />
            ) : null}
            <Figure icon={<IconLeaf size={20} />} caption="Últimos 50 km" value={fmt(s.last50)} unit="kWh/100km" />
          </GlassCard>
        </div>
      </div>
    </section>
  );
}

/** Photo and looping drone shot. The video is skipped with reduced motion and paused off screen. */
function Scene() {
  const ref = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let visible = true;
    const sync = () => {
      if (reduced.matches || !visible) return v.pause();
      if (!v.src) v.src = "/scene/drone.mp4";
      v.play().catch(() => {}); // autoplay refused: the still picture stays
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      sync();
    });
    io.observe(v);
    reduced.addEventListener("change", sync);
    return () => {
      io.disconnect();
      reduced.removeEventListener("change", sync);
    };
  }, []);
  return (
    <div aria-hidden className="absolute inset-x-0 top-0 h-[62svh] overflow-hidden xl:h-full">
      {/* A 16:10 box that covers the area, so photo and video always line up. */}
      <div className="absolute left-1/2 top-1/2 aspect-[16/10] min-h-full min-w-full -translate-x-1/2 -translate-y-1/2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/scene/valley.jpg" alt="" className="absolute inset-0 h-full w-full" />
        {/* The video is the photo mirror-padded by 96/1728 on each side. */}
        <video
          ref={ref}
          muted
          loop
          playsInline
          preload="none"
          tabIndex={-1}
          onLoadedData={() => setReady(true)}
          className={`absolute left-[-5.556%] top-0 h-full w-[111.11%] max-w-none object-fill transition-opacity duration-[800ms] motion-reduce:hidden ${ready ? "opacity-100" : "opacity-0"}`}
        />
      </div>
    </div>
  );
}

function ChipIcon({ chip }: { chip: Glance }) {
  const bad = chip.tone === "warning" || chip.tone === "serious" || chip.tone === "critical";
  return (
    <span className={`grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full ${bad ? "bg-[#c2410c] text-white" : "bg-[#f59e0b] text-sun-ink"}`}>
      {bad ? <IconAlert size={12} strokeWidth={2.25} /> : (chip.icon ?? <IconCheck size={12} strokeWidth={2.5} />)}
    </span>
  );
}

function GlassCard({ label, action, className = "", d, children }: { label?: string; action?: ReactNode; className?: string; d: number; children: ReactNode }) {
  return (
    <section className={`enter relative overflow-hidden rounded-2xl bg-glass text-ink backdrop-blur-[14px] ${className}`} style={delay(d)}>
      {label ? (
        <h2 className={`${MONO} absolute left-3.5 top-3.5 z-10 text-[12.5px] leading-none`}>
          <span aria-hidden className="mr-[0.2em] tracking-[-0.16em]">
            ::
          </span>
          {label}
        </h2>
      ) : null}
      {action ? <div className="absolute right-3 top-2.5 z-10">{action}</div> : null}
      {children}
    </section>
  );
}

function greeting(): string {
  const h = new Date().getHours();
  return h < 6 || h >= 20 ? "Boa noite!" : h < 12 ? "Bom dia!" : "Boa tarde!";
}

function StatusCard({ data, loading, online, onSearch }: { data: VehicleOverview | null; loading: boolean; online: number | null; onSearch: (q: string) => void }) {
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = String(new FormData(e.currentTarget).get("q") ?? "").trim();
    if (q) onSearch(q);
  };
  const read = toDate(data?.realtime?.time);
  return (
    <GlassCard className="enter-up h-[137px] md:col-span-2 xl:col-span-1 xl:col-start-1 xl:row-start-2" d={700}>
      <div className="px-3.5 pt-3">
        <h2 className="text-[25px] leading-tight tracking-[-0.02em]">{data ? greeting() : "Olá!"}</h2>
        <p className="mt-0.5 flex items-center gap-1.5 truncate text-[14.5px] text-ink-2">
          {loading ? (
            <>
              <IconRefresh size={13} className="shrink-0 animate-spin" />
              {data ? "A contactar o carro…" : "A ligar à BYD, pode demorar 30 segundos"}
            </>
          ) : data ? (
            <>
              {online === null ? "Estado desconhecido" : online > 0 ? "Carro online" : "Carro em repouso"}
              {read ? ` · leitura ${timeAgo(read.getTime())}` : ""}
            </>
          ) : (
            "Sem dados do carro"
          )}
        </p>
      </div>
      <form onSubmit={submit} role="search" className="absolute inset-x-[9px] bottom-[9px] flex h-[37px] items-center rounded-[11px] bg-surface-2 pl-3 focus-within:ring-2 focus-within:ring-accent">
        <input
          name="q"
          type="search"
          disabled={!data}
          aria-label="Pesquisar em todos os dados do carro"
          placeholder="PESQUISAR NOS DADOS"
          className="h-full min-w-0 flex-1 bg-transparent font-mono text-base font-medium tracking-[0.06em] outline-none placeholder:text-[12.5px] placeholder:text-ink-2 sm:text-[12.5px]"
        />
        <button type="submit" disabled={!data} aria-label="Pesquisar" className="grid h-full w-10 place-items-center">
          <IconSearch size={17} />
        </button>
      </form>
    </GlassCard>
  );
}

function MapCard({ gps, error, report, pending }: { gps: Json | null; error?: string; report: HistoryReport | null; pending: boolean }) {
  const lat = num(gps?.latitude);
  const lon = num(gps?.longitude);
  const valid = lat !== null && lon !== null && !(lat === 0 && lon === 0);
  const trip = report?.trips[0];
  // Draw the last trip only when the car is still where it ended (within about 300 m).
  const { points, km } = useMemo(() => {
    if (lat === null || lon === null) return { points: [], km: null };
    const end = trip?.path[trip.path.length - 1];
    const near = end && Math.abs(end.lat - lat) < 0.003 && Math.abs(end.lon - lon) < 0.004;
    return trip && near && trip.path.length > 1 ? { points: trip.path, km: trip.km } : { points: [{ lat, lon }], km: null };
  }, [lat, lon, trip]);
  return (
    <GlassCard
      className="enter-up h-[215px] xl:col-start-1 xl:row-start-3"
      d={820}
      action={
        valid ? (
          <a
            href={`https://www.google.com/maps?q=${lat},${lon}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-6 items-center gap-1 rounded-md bg-glass px-2 text-xs font-medium hover:underline"
          >
            Google Maps <IconExternal size={11} />
          </a>
        ) : null
      }
    >
      <h2 className={`${MONO} absolute left-2 top-2.5 z-10 rounded-md bg-glass px-1.5 py-1.5 text-[12.5px] leading-none`}>
        <span aria-hidden className="mr-[0.2em] tracking-[-0.16em]">
          ::
        </span>
        Localização
      </h2>
      {valid ? (
        <>
          <TripMap points={points} fill />
          <p className="tabular absolute bottom-2 left-2 rounded-md bg-glass px-2 py-1 text-xs leading-tight" title={`${lat.toFixed(5)}, ${lon.toFixed(5)}`}>
            {km !== null ? `Última viagem ${fmt(km, "km")} · ` : ""}GPS {timeAgo(gps?.gpsTimeStamp ?? gps?.time)}
          </p>
        </>
      ) : (
        <p className="grid h-full place-items-center px-6 text-center text-sm text-ink-2">
          {pending ? "À espera da posição…" : (error ?? "O carro ainda não enviou a posição GPS.")}
        </p>
      )}
    </GlassCard>
  );
}

function PhotoCard({ vehicle, report }: { vehicle: Json | null; report: HistoryReport | null }) {
  const photo = str(vehicle?.picMainUrl);
  const n = report?.totals.trips;
  return (
    <GlassCard className="enter-up h-[215px] xl:col-start-2 xl:row-start-3" d={940}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={photo ?? "/scene/hiker.jpg"}
        alt={photo ? "Fotografia do veículo" : ""}
        className={`absolute inset-0 h-full w-full ${photo ? "object-contain p-3 pb-12" : "object-cover object-[72%_50%]"}`}
      />
      <Link href="/history" className="group absolute bottom-2.5 left-2.5 flex items-center gap-[7px] text-sun-ink">
        <span className="grid h-[38px] w-[38px] place-items-center rounded-full bg-white transition-transform duration-200 group-hover:scale-[1.08] motion-reduce:transform-none">
          <svg viewBox="0 0 14 14" className="ml-0.5 w-3.5" aria-hidden>
            <path d="M2.5 1.5v11l9.5-5.5z" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          </svg>
        </span>
        <span className="flex h-8 items-center gap-1.5 rounded-[9px] bg-sun-light px-2.5 text-sm">
          <IconRoute size={16} />
          {n === undefined ? "Histórico" : `${fmt(n, "", 0)} ${n === 1 ? "viagem" : "viagens"}`}
        </span>
      </Link>
    </GlassCard>
  );
}

// ------------------------------------------------------------------ battery gauge

/** Counts up from 0 the first time a value arrives, then follows it. */
function useCountUp(value: number | null): number | null {
  const [shown, setShown] = useState<number | null>(null);
  const done = useRef(false);
  useEffect(() => {
    if (value === null) return;
    const ms = done.current || matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1500;
    const t0 = performance.now();
    let id = requestAnimationFrame(function step(now) {
      const p = ms ? Math.min(1, Math.max(0, now - t0) / ms) : 1;
      setShown(Math.round(value * (1 - (1 - p) ** 3)));
      if (p < 1) id = requestAnimationFrame(step);
      else done.current = true;
    });
    return () => cancelAnimationFrame(id);
  }, [value]);
  return value === null ? null : shown;
}

function BatteryCard({ s, error }: { s: ReturnType<typeof readState>; error?: string }) {
  const id = useId();
  const shown = useCountUp(s.soc === null ? null : Math.round(s.soc));
  const p = Math.max(0, Math.min(100, shown ?? 0)) / 100;
  const low = s.soc !== null && s.soc <= 20;
  const [from, mid, to] = low ? ["#f3d3c4", "#f18a59", "#d0612b"] : ["#f7dfa3", "#f8c44c", "#f6b12a"];
  const at = (r: number) => ({ x: 142.5 - r * Math.cos(Math.PI * p), y: 178 - r * Math.sin(Math.PI * p) });
  const tip = at(106);
  return (
    <GlassCard label="Bateria" className="enter-side h-[380px] md:flex-1 xl:flex-none short:h-[330px]" d={500}>
      <div className="absolute inset-x-[9px] bottom-[97px] top-[41px] rounded-[11px] bg-surface-2">
        <svg viewBox="0 0 285 242" className="h-full w-full" role="img" aria-label={s.soc === null ? "Bateria desconhecida" : `Bateria a ${Math.round(s.soc)} %, ${CHARGE_LABEL[s.status]}`}>
          <defs>
            <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="36" x2="249" y1="0" y2="0">
              <stop stopColor={from} />
              <stop offset="0.55" stopColor={mid} />
              <stop offset="1" stopColor={to} />
            </linearGradient>
          </defs>
          <rect x="87.5" y="12" width="110" height="26" rx="13" fill="var(--surface-1)" />
          <text x="142.9" y="29" textAnchor="middle" className="fill-ink font-mono text-[11.5px] font-medium tracking-[0.06em]">
            {s.online === null ? "SEM ESTADO" : s.online > 0 ? "ONLINE" : "EM REPOUSO"}
          </text>
          <path d="M36.5 178a106 106 0 0 1 212 0" fill="none" stroke="var(--surface-3)" strokeWidth="24" strokeLinecap="round" />
          <path d="M58.5 178a84 84 0 0 1 168 0" fill="none" stroke="var(--surface-1)" strokeWidth="3.5" strokeLinecap="round" />
          {shown ? (
            <>
              <path d={`M36.5 178A106 106 0 0 1 ${tip.x} ${tip.y}`} fill="none" stroke={`url(#${id})`} strokeWidth="24" strokeLinecap="round" />
              <circle cx="36.5" cy="178" r="8" fill="#fff" />
              <circle cx={tip.x} cy={tip.y} r="8" fill="#fff" />
            </>
          ) : null}
          <text x="142.5" y="174" textAnchor="middle" className="tabular fill-ink text-[70px] font-light tracking-[-0.045em]">
            {shown ?? "—"}
            {shown === null ? null : <tspan className="text-[34px]">%</tspan>}
          </text>
          <g textAnchor="middle" className="fill-ink-2 text-[14px]">
            <text x="36.5" y="217">
              0%
            </text>
            <text x="142.5" y="217" className="fill-ink">
              {CHARGE_LABEL[s.status]}
            </text>
            <text x="248.5" y="217">
              100%
            </text>
          </g>
        </svg>
        {error ? <p className="absolute inset-x-3 bottom-1 truncate text-center text-[11px] text-serious" title={error}>{error}</p> : null}
      </div>
      <dl className="absolute inset-x-[9px] bottom-[9px] grid h-20 grid-cols-2 gap-2">
        {s.charging ? (
          <>
            <Tile icon={<IconBolt size={14} />} color="#f59e0b" label="Potência" value={fmt(s.power, s.powerUnit)} />
            <Tile
              icon={<IconClock size={14} />}
              color="#fbd06a"
              label={s.minsLeft ? `Falta ${Math.floor(s.minsLeft / 60)}h${String(s.minsLeft % 60).padStart(2, "0")}` : "Completa"}
              value={s.doneAt ? new Date(s.doneAt).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" }) : "—"}
            />
          </>
        ) : (
          <>
            <Tile icon={<IconThermo size={14} />} color="#f59e0b" label="Interior" value={fmt(s.inside, "°C", 0)} />
            <Tile icon={<IconGauge size={14} />} color="#fbd06a" label={s.gear ?? "Velocidade"} value={fmt(s.speed, "km/h", 0)} />
          </>
        )}
      </dl>
    </GlassCard>
  );
}

function Tile({ icon, color, label, value }: { icon: ReactNode; color: string; label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col justify-between rounded-[11px] bg-surface-2 px-3 py-[11px]">
      <dt className={`${MONO} flex items-center gap-2 truncate text-xs`}>
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-sun-ink" style={{ background: color }}>
          {icon}
        </span>
        <span className="truncate">{label}</span>
      </dt>
      <dd className="tabular truncate font-mono text-[18.5px] font-medium leading-none tracking-[-0.02em]">{value}</dd>
    </div>
  );
}

function Figure({ icon, caption, value, unit }: { icon: ReactNode; caption: string; value: string; unit: string }) {
  return (
    <div className="flex min-h-[94px] flex-1 flex-col justify-between rounded-[11px] bg-surface-2 p-[11px] short:min-h-[70px] short:px-2.5 short:py-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-sun/30 short:h-7 short:w-7">{icon}</span>
        <span className={`${MONO} truncate text-xs text-ink-2`}>{caption}</span>
      </div>
      <p className="tabular whitespace-nowrap text-[42px] font-light short:text-[29px] leading-none tracking-[-0.04em]">
        {value} {value === "—" ? null : <span className="text-[0.5em] tracking-[-0.01em] text-ink-2">{unit}</span>}
      </p>
    </div>
  );
}

// ------------------------------------------------------------------ trends

type Trend = "soc" | "consumption" | "trips" | "charges";
const TRENDS: { id: Trend; label: string }[] = [
  { id: "soc", label: "Bateria" },
  { id: "consumption", label: "Consumo" },
  { id: "trips", label: "Viagens" },
  { id: "charges", label: "Cargas" },
];
const LINE = "var(--text-primary)";
const REST = "var(--text-tertiary)";

function TrendCard({ data, report, soc, doneAt }: { data: VehicleOverview | null; report: HistoryReport | null; soc: number | null; doneAt: number | null }) {
  const [tab, setTab] = useState<Trend>("soc");
  const id = useId();
  const legend: Record<Trend, [string, string][]> = {
    soc: doneAt ? [["Leituras", LINE], ["Previsão", REST]] : [["Leituras", LINE]],
    consumption: [["Tu", "var(--sun)"], ["Modelo", REST]],
    trips: [["km por dia", "var(--sun)"]],
    charges: [["kWh por dia", "var(--sun)"]],
  };
  const move = (e: React.KeyboardEvent, i: number) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = TRENDS[(i + step + TRENDS.length) % TRENDS.length].id;
    setTab(next);
    document.getElementById(`${id}${next}`)?.focus();
  };
  return (
    <GlassCard
      label={tab === "soc" ? "Evolução" : TRENDS.find((t) => t.id === tab)?.label}
      className="enter-up h-[215px] md:col-span-2 xl:col-span-1 xl:col-start-3 xl:row-start-3"
      d={1060}
      action={
        <ul className={`${MONO} flex gap-2.5 pt-1 text-[10.5px] leading-3 text-ink-2`}>
          {legend[tab].map(([label, color]) => (
            <li key={label} className="flex items-center gap-1.5">
              <span className="h-[7px] w-[7px] rounded-full" style={{ background: color }} />
              {label}
            </li>
          ))}
        </ul>
      }
    >
      <div role="tabpanel" id={`${id}panel`} aria-labelledby={id + tab} className="absolute inset-x-3.5 bottom-[50px] top-9">
        {tab === "soc" ? (
          <SocView report={report} soc={soc} readAt={toDate(data?.realtime?.time)?.getTime() ?? null} doneAt={doneAt} />
        ) : tab === "consumption" ? (
          <ConsumptionView energy={data?.energy ?? null} />
        ) : (
          <DaysView days={report?.days ?? null} metric={tab === "trips" ? "km" : "kwhCharged"} />
        )}
      </div>
      <div role="tablist" aria-label="Tendências" className="absolute inset-x-[9px] bottom-[9px] flex h-[37px] gap-0.5 rounded-[11px] bg-surface-2 p-1">
        {TRENDS.map((t, i) => (
          <button
            key={t.id}
            id={id + t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            aria-controls={`${id}panel`}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setTab(t.id)}
            onKeyDown={(e) => move(e, i)}
            className={`${MONO} flex-1 rounded-lg text-[11px] transition-colors ${tab === t.id ? "bg-sun-light text-sun-ink" : "hover:bg-surface-3"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
    </GlassCard>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="grid h-full place-items-center text-center text-sm text-ink-2">{children}</p>;
}

const H = 129;
const AXIS = "fill-ink font-mono text-[10px] font-medium tracking-[0.04em]";

/** Battery level read so far, then a dotted line to 100% while the car charges. */
function SocView({ report, soc, readAt, doneAt }: { report: HistoryReport | null; soc: number | null; readAt: number | null; doneAt: number | null }) {
  const [box, W] = useWidth(360);
  const all = report?.socSeries ?? [];
  const last = all[all.length - 1];
  const pts = soc !== null && readAt !== null && (!last || readAt > last.t) ? [...all, { t: readAt, soc }] : all;
  const end = pts[pts.length - 1];
  // The last 48 hours, or everything there is when that has too few readings.
  const recent = pts.filter((p) => p.t >= end.t - 48 * 3600_000);
  const list = recent.length >= 4 ? recent : pts;
  if (list.length < 2) {
    return (
      <div ref={box} className="h-full">
        <Empty>{report ? "Ainda não há leituras suficientes para o gráfico." : "A carregar o histórico…"}</Empty>
      </div>
    );
  }
  const t0 = list[0].t;
  const forecast = doneAt && doneAt > end.t ? doneAt : null;
  // The forecast gets the last third, so a short charge stays readable next to two days of readings.
  const split = forecast ? W * 0.68 : W - 34;
  const x = (t: number) => 3 + ((t - t0) / Math.max(1, end.t - t0)) * (split - 3);
  const y = (v: number) => 14 + (1 - v / 100) * (H - 14 - 26);
  const d = list.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)} ${y(p.soc).toFixed(1)}`).join("");
  const charges = (report?.charges ?? []).filter((c) => c.end > t0 && c.end < end.t);
  return (
    <div ref={box} className="h-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" role="img" aria-label={`Bateria de ${list[0].soc} % para ${end.soc} %${forecast ? `, 100 % previsto para ${fmtDate(forecast)}` : ""}`}>
        <path d={`M0 ${y(0)}H${W}`} stroke="var(--axis)" />
        {forecast ? (
          <path d={`M${split} ${y(end.soc)}L${W - 8} ${y(100)}`} fill="none" stroke={REST} strokeWidth="2.6" strokeLinecap="round" strokeDasharray="0 6" />
        ) : null}
        <path key={list.length > 2 ? "line" : "short"} d={d} pathLength={1} fill="none" stroke={LINE} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" className="draw-line" />
        {charges.map((c) => (
          <circle key={c.start} cx={x(c.end)} cy={y(c.socEnd)} r="5" fill="var(--sun)" stroke="var(--surface-1)" strokeWidth="2">
            <title>{`Carga até ${fmt(c.socEnd, "%", 0)}, ${fmtDate(c.end)}`}</title>
          </circle>
        ))}
        <circle cx={split} cy={y(end.soc)} r="6" fill="var(--sun)" stroke="var(--surface-1)" strokeWidth="2" />
        {forecast ? <circle cx={W - 8} cy={y(100)} r="5" fill="var(--sun)" stroke="var(--surface-1)" strokeWidth="2" /> : null}
        <text x={split} y={y(end.soc) + (end.soc > 25 ? 20 : -11)} textAnchor="middle" className={AXIS}>
          {fmt(end.soc, "", 0)}%
        </text>
        <text x="0" y={H - 6} className={AXIS}>
          {fmtDate(t0)}
        </text>
        <text x={forecast ? split : W} y={H - 6} textAnchor={forecast ? "middle" : "end"} className={AXIS}>
          {new Date(end.t).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" })}
        </text>
        {forecast ? (
          <text x={W} y={H - 6} textAnchor="end" className={AXIS}>
            {new Date(forecast).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" })}
          </text>
        ) : null}
      </svg>
    </div>
  );
}

/** Bars with their value on top, and an optional dotted reference per bar. */
function Bars({ items, label }: { items: { name: string; value: number | null; ref?: number | null }[]; label: string }) {
  const [box, W] = useWidth(360);
  const max = Math.max(1, ...items.map((i) => Math.max(i.value ?? 0, i.ref ?? 0)));
  const step = W / items.length;
  const bw = Math.min(40, step - 8);
  const y = (v: number) => 18 + (1 - v / max) * (H - 18 - 22);
  const cx = (i: number) => step * (i + 0.5);
  const refs = items.flatMap((it, i) => (it.ref ? [`${cx(i)} ${y(it.ref)}`] : []));
  return (
    <div ref={box} className="h-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" role="img" aria-label={`${label}: ${items.map((i) => `${i.name} ${fmt(i.value)}`).join(", ")}`}>
        <path d={`M0 ${y(0)}H${W}`} stroke="var(--axis)" />
        {items.map((it, i) => (
          <g key={i}>
            <title>{`${it.name}: ${fmt(it.value)}${it.ref ? ` (modelo ${fmt(it.ref)})` : ""}`}</title>
            <rect x={step * i} y="0" width={step} height={H} fill="transparent" />
            {it.value ? <path d={`M${cx(i) - bw / 2} ${y(0)}V${y(it.value) + 4}q0-4 4-4h${bw - 8}q4 0 4 4V${y(0)}z`} fill="var(--sun)" /> : null}
            <text x={cx(i)} y={y(Math.max(it.value ?? 0, it.ref ?? 0)) - 6} textAnchor="middle" className={AXIS}>
              {it.value ? fmt(it.value) : ""}
            </text>
            <text x={cx(i)} y={H - 5} textAnchor="middle" className={AXIS}>
              {it.name}
            </text>
          </g>
        ))}
        {refs.length > 1 ? <path d={`M${refs.join("L")}`} fill="none" stroke={REST} strokeWidth="2.6" strokeLinecap="round" strokeDasharray="0 6" /> : null}
      </svg>
    </div>
  );
}

function ConsumptionView({ energy }: { energy: Json | null }) {
  const list = (key: string) => {
    const v = (energy?.[key] as Json | undefined)?.energyConsumption;
    return Array.isArray(v) ? v.map((n) => num(n, { negativeIsNull: true })) : [];
  };
  const own = list("selfGraph");
  const model = list("autoModelGraph");
  if (!own.some((v) => v)) return <Empty>{energy ? "A BYD ainda não tem consumo dos últimos dias." : "Sem dados de consumo."}</Empty>;
  return <Bars label="Consumo em kWh/100km" items={own.map((value, i) => ({ name: `${i + 1}`, value, ref: model[i] }))} />;
}

function DaysView({ days, metric }: { days: PeriodStats[] | null; metric: "km" | "kwhCharged" }) {
  if (!days) return <Empty>A carregar o histórico…</Empty>;
  const byKey = new Map(days.map((d) => [d.key, d[metric]]));
  const items = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - 6 + i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return { name: `${d.getDate()}/${d.getMonth() + 1}`, value: byKey.get(key) ?? 0 };
  });
  if (!items.some((i) => i.value)) return <Empty>{metric === "km" ? "Sem viagens nos últimos 7 dias." : "Sem cargas nos últimos 7 dias."}</Empty>;
  return <Bars label={metric === "km" ? "Quilómetros por dia" : "Energia carregada por dia em kWh"} items={items} />;
}

export function HeroError({ children, onRetry }: { children: ReactNode; onRetry: () => void }) {
  return (
    <Notice
      tone="critical"
      action={
        <button onClick={onRetry} className="shrink-0 text-sm font-semibold text-accent hover:underline">
          Tentar de novo
        </button>
      }
    >
      <span className="font-medium">Não foi possível obter os dados.</span> <span className="text-ink-2">{children}</span>
    </Notice>
  );
}
