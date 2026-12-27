"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import type { Json, VehicleOverview } from "@/lib/byd/types";
import type { HistoryReport } from "@/lib/history/types";
import { chargeLimit, chargeStatus, num, str } from "@/lib/format";
import type { I18n } from "@/lib/i18n";
import type { Pair } from "@/lib/i18n/lang";
import { ChargeEta, doneClock, useChargeView } from "./charge-eta";
import { ChargeSimulator } from "./charge-simulator";
import { useAdminHint } from "./nav";
import { IconAlert, IconBattery, IconBolt, IconCar, IconChevron, IconGauge, IconLeaf, IconOdometer, IconPlug, IconRoute, IconThermo } from "./icons";
import { useI18n } from "./language";
import { AdminMark } from "./ui";

const d = (s: number) => ({ "--d": `${s}s` }) as CSSProperties;

/** The numbers the first screen shows, read from the raw BYD payloads. */
function readState(data: VehicleOverview | null) {
  const rt = data?.realtime ?? null;
  const ch = data?.charging ?? null;
  const pos = { negativeIsNull: true };
  const status = chargeStatus(rt, ch);
  const charging = status === "charging";
  const rate = num(rt?.rate);
  const near = (data?.energy?.nearestEnergyConsumption ?? {}) as Json;
  const cum = (data?.energy?.cumulativeEnergyConsumption ?? {}) as Json;
  return {
    status,
    charging,
    soc: num(rt?.elecPercent, pos) ?? num(ch?.soc, pos) ?? num(rt?.powerBattery, pos),
    range: num(rt?.enduranceMileage, pos) ?? num(rt?.evEndurance, pos),
    fuelPct: num(rt?.oilPercent, pos),
    odometer: num(rt?.totalMileage) ?? num(data?.vehicle.totalMileage),
    power: charging ? (num(ch?.chargePower ?? rt?.chargePower) ?? (rate !== null && rate > -999 ? Math.abs(rate) : null)) : null,
    powerUnit: str(ch?.chargePowerUnit ?? rt?.chargePowerUnit) ?? "kW",
    last50: num(near.avgEvConsumption) ?? num(rt?.recent50kmEnergy) ?? num(rt?.nearestEnergyConsumption),
    lifetime: num(cum.avgEvConsumption) ?? num(rt?.totalEnergy),
    inside: num(rt?.tempInCar),
    speed: num(rt?.speed),
  };
}
type State = ReturnType<typeof readState>;

/** The next automatic reading: a time, or why there is none. `check` offers to show one that should be done. */
export type NextChip = { text: string; warning?: boolean; check?: boolean };

/** What the doors, tyres and systems say, summed up by the dashboard. */
export type Summary = { locked: boolean | null; ok: string[]; warnings: string[] };

/** The two lines of the headline. `done` is the second one of a charge whose end is known. */
function headline(s: State, locked: boolean | null, done: string | null, { t, fmt }: I18n): [string, string] {
  if (s.speed !== null && s.speed > 0) return [t("On the road", "Em viagem"), t(`at ${fmt(s.speed, "km/h", 0)}`, `a ${fmt(s.speed, "km/h", 0)}`)];
  if (s.charging) return [t("Charging", "A carregar"), done ? done : s.power !== null ? t(`at ${fmt(s.power, s.powerUnit)}`, `a ${fmt(s.power, s.powerUnit)}`) : t("right now", "neste momento")];
  if (s.status === "plugged") return [t("Parked", "Estacionado"), t("and plugged in", "e ligado à corrente")];
  if (s.status === "scheduled") return [t("Parked", "Estacionado"), t("charge scheduled", "com carga agendada")];
  return [t("Parked", "Estacionado"), locked === null ? t("and not charging", "e sem carregar") : locked ? t("and locked", "e trancado") : t("and unlocked", "e destrancado")];
}

/** First screen of the "Agora" page: the car's state in words, its battery over time and four cards. */
export function Hero({
  data,
  summary,
  loading,
  reading,
  report,
  next,
  onCheck,
  travelling,
  error,
  onRetry,
}: {
  data: VehicleOverview | null;
  summary: Summary;
  loading: boolean;
  reading: string | null;
  report: HistoryReport | null;
  next: NextChip | null;
  onCheck: () => void;
  /** Modo Viagem is on: said here so that nobody forgets it. */
  travelling: boolean;
  error: string | Pair | null;
  onRetry: () => void;
}) {
  const loc = useI18n();
  const { fmt, say, t, timeAgo } = loc;
  const s = readState(data);
  const admin = useAdminHint();
  const charge = useChargeView(data, report);
  const [line1, line2] = data ? headline(s, summary.locked, doneClock(charge, loc), loc) : error ? [t("No data", "Sem dados"), t("from the car", "do carro")] : [t("Connecting", "A ligar"), t("to your car", "ao teu carro")];
  const first = data ? 0.1 : 0.56;
  const facts = [
    summary.ok.length ? `${summary.ok.join(", ")}.` : null,
    s.inside !== null ? t(`Cabin at ${fmt(s.inside, "°C", 0)}.`, `Interior a ${fmt(s.inside, "°C", 0)}.`) : null,
  ].filter(Boolean);
  const trip = report?.trips[0];
  const kmToday = report ? (report.days.find((x) => x.key === dayKey(new Date()))?.km ?? 0) : 0;
  const metrics = [
    { icon: <IconBolt />, label: t("Charging power", "Potência de carga"), v: s.power !== null ? fmt(s.power, s.powerUnit) : null },
    { icon: <IconGauge />, label: t("Fuel tank", "Depósito"), v: s.fuelPct !== null ? fmt(s.fuelPct, "%", 0) : null },
    { icon: <IconThermo />, label: t("Cabin temperature", "Temperatura interior"), v: s.inside !== null ? fmt(s.inside, "°C", 0) : null },
  ]
    .filter((m) => m.v)
    .slice(0, s.range !== null ? 2 : 3);

  return (
    <section aria-label={t("Current state of the car", "Estado atual do carro")} className="stage">
      <div className="hero">
        <div className="flex flex-wrap gap-2">
          {travelling ? (
            <Link href="/settings" className="chip chip-travel a-rise" style={d(0.4)} data-testid="travel-note" title={t("There are no automatic readings. Press to open Settings and turn Travel Mode off.", "Não há leituras automáticas. Carrega para abrires as Definições e desligares o Modo Viagem.")}>
              <IconCar size={17} />
              {t("Travel Mode on: only Refresh reads the car", "Modo Viagem ligado: só Atualizar lê o carro")}
            </Link>
          ) : null}
          <span className="chip sheen a-wipe-right tabular" style={d(0.44)}>
            {loading ? t("Contacting the car…", "A contactar o carro…") : reading ? reading : t("State of the car", "Estado do carro")}
          </span>
          {!next || loading ? null : next.check ? (
            <button onClick={onCheck} className="chip a-rise tabular" style={d(0.47)} title={t("Shows the automatic reading that should already be done. Doesn't contact the car.", "Mostra a leitura automática que já deve ter sido feita. Não contacta o carro.")}>
              {next.text}
            </button>
          ) : next.warning && admin ? (
            <Link href="/admin" className="chip a-rise" style={d(0.47)} title={t("See why in Administration", "Ver o motivo na Administração")}>
              <IconAlert size={15} className="text-warning" />
              {next.text}
              <AdminMark />
            </Link>
          ) : (
            <span className="chip a-rise tabular" style={d(0.47)}>
              {next.warning ? <IconAlert size={15} className="text-warning" /> : null}
              {next.text}
            </span>
          )}
          {summary.warnings.map((w) => (
            <a key={w} href="#details" className="chip a-rise" style={d(0.5)}>
              <IconAlert size={15} className="text-warning" />
              {w}
            </a>
          ))}
        </div>
        <h1 key={line1 + line2} className={line2.length > 15 ? "long" : undefined}>
          <span className="ln">
            <span className="a-line" style={d(first)}>
              {line1}
            </span>
          </span>
          <span className="ln">
            <span className="a-line" style={d(first + 0.11)}>
              {line2}
            </span>
          </span>
        </h1>
        {error ? (
          <div role="alert" className="blurb a-rise">
            <p>
              <IconAlert size={16} className="mr-1.5 inline align-[-3px] text-critical" />
              {t("The data couldn't be read.", "Não foi possível obter os dados.")} {say(error)}
            </p>
            <button onClick={onRetry} className="mt-1 font-semibold underline underline-offset-4">
              {t("Try again", "Tentar de novo")}
            </button>
          </div>
        ) : (
          <p key={data ? "data" : "wait"} className="blurb a-wipe-down" style={d(data ? 0.4 : 0.9)}>
            {data ? facts.join(" ") : t("The car can take up to 30 seconds to answer.", "O carro pode demorar até 30 segundos a responder.")}
          </p>
        )}
        {error ? null : <ChargeEta view={charge} delay={0.55} />}
        {/* A new car starts again from its own last charge. */}
        {data && report ? <ChargeSimulator key={data.vin} off={!!error || s.charging} soc={s.soc} limitSoc={chargeLimit(data.realtime, data.charging)} report={report} delay={0.55} /> : null}
      </div>

      <SocForecast report={report} soc={s.soc} readAt={data ? readAt(data) : null} />

      <div className="rail">
        <section className="lcard big sheen a-card order-2 desk:order-none" style={d(0.8)}>
          <div className="flex items-center justify-between text-[calc(17*var(--u))] font-medium">
            <h2>{s.range !== null ? t("Range", "Autonomia") : t("Battery", "Bateria")}</h2>
            {s.charging ? <IconBolt size={20} /> : s.status === "plugged" ? <IconPlug size={20} /> : <IconBattery size={20} />}
          </div>
          {/* The range leads; the battery takes its place only when the car sends no range. */}
          <p className="big-temp tabular">
            {s.range !== null ? fmt(s.range, "", 0) : s.soc !== null ? fmt(s.soc, "", 0) : "—"}
            {s.range !== null ? <i className="unit">km</i> : s.soc !== null ? <i>%</i> : null}
          </p>
          {s.range !== null && s.soc !== null ? (
            <div className="soc-bar" aria-hidden>
              <span className={s.soc <= 20 && !s.charging ? "low" : undefined} style={{ width: `${Math.min(100, Math.max(0, s.soc))}%` }} />
            </div>
          ) : null}
          <ul className="flex min-h-[calc(20*var(--u))] justify-between text-[calc(14.5*var(--u))] font-medium">
            {s.range !== null && s.soc !== null ? <li className="tabular whitespace-nowrap">{t(`${fmt(s.soc, "%", 0)} battery`, `${fmt(s.soc, "%", 0)} de bateria`)}</li> : null}
            {metrics.map((m) => (
              <li key={m.label} title={m.label} className="tabular flex items-center gap-[calc(6*var(--u))] whitespace-nowrap [&_svg]:h-[calc(17*var(--u))] [&_svg]:w-[calc(17*var(--u))]">
                {m.icon}
                <span className="sr-only">{m.label}</span>
                {m.v}
              </li>
            ))}
          </ul>
        </section>
        <RowCard
          href="/history"
          delay={0.92}
          small={t("Last trip", "Última viagem")}
          title={trip ? dayAndTime(trip.start, loc) : t("No trips", "Sem viagens")}
          sub={trip ? timeAgo(trip.end) : t("They appear here after you drive", "Aparecem aqui depois de conduzires")}
          value={trip ? fmt(trip.km, "", trip.km < 100 ? 1 : 0) : null}
          unit="km"
          icon={<IconRoute />}
        />
        <RowCard
          href="/history"
          delay={1.03}
          small={t("Consumption", "Consumo")}
          title={t("Last 50 km", "Últimos 50 km")}
          sub={s.lifetime !== null ? t(`Overall average ${fmt(s.lifetime)}`, `Média geral ${fmt(s.lifetime)}`) : t("BYD's average", "Média da BYD")}
          value={s.last50 !== null ? fmt(s.last50) : null}
          unit="kWh/100km"
          icon={<IconLeaf />}
        />
        <RowCard
          href="#details"
          delay={1.14}
          small={t("Vehicle", "Viatura")}
          title={t("Mileage", "Quilómetros")}
          sub={kmToday ? t(`Today ${fmt(kmToday, "km")}`, `Hoje ${fmt(kmToday, "km")}`) : t("No trips today", "Sem viagens hoje")}
          value={s.odometer !== null ? fmt(s.odometer, "", 0) : null}
          unit="km"
          icon={<IconOdometer />}
        />
      </div>

      <a
        href="#details"
        className="a-rise absolute bottom-[calc(36*var(--u))] left-[calc(126*var(--u))] hidden items-center gap-2 text-[calc(14*var(--u))] font-medium [text-shadow:0_0_12px_rgba(4,16,24,.8)] hover:underline desk:flex"
        style={d(2.4)}
      >
        {t("See all details", "Ver todos os detalhes")} <IconChevron size={16} />
      </a>
    </section>
  );
}

function readAt(data: VehicleOverview): number {
  const raw = Number(data.realtime?.time);
  return Number.isFinite(raw) && raw > 0 ? (raw < 1e12 ? raw * 1000 : raw) : data.fetchedAt;
}

/** Key of a day in the history report, e.g. "2026-01-31". */
function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function dayAndTime(at: number, { t, time, date }: I18n): string {
  const day = new Date(at).toDateString();
  const y = new Date();
  y.setDate(y.getDate() - 1);
  const label = day === new Date().toDateString() ? t("Today", "Hoje") : day === y.toDateString() ? t("Yesterday", "Ontem") : date(at, { day: "2-digit", month: "2-digit" });
  return `${label}, ${time(at)}`;
}

function RowCard({ href, delay, small, title, sub, value, unit, icon }: { href: string; delay: number; small: string; title: string; sub: string; value: string | null; unit: string; icon: ReactNode }) {
  return (
    <Link href={href} className="lcard row sheen a-card" style={d(delay)}>
      <span className="min-w-0">
        <span className="block text-[calc(13*var(--u))] text-white/90">{small}</span>
        <span className="mt-[calc(5*var(--u))] block truncate text-[calc(17.5*var(--u))] font-semibold tracking-[-0.02em]">{title}</span>
        <span className="mt-[calc(9*var(--u))] block text-[calc(13*var(--u))] leading-tight text-white/90">{sub}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end">
        <span className="tabular flex items-center gap-[calc(9*var(--u))] text-[calc(33*var(--u))] leading-none tracking-[-0.03em] [&_svg]:h-[calc(23*var(--u))] [&_svg]:w-[calc(23*var(--u))]">
          {value ?? "—"}
          {icon}
        </span>
        {value ? <span className="mt-[calc(7*var(--u))] text-[calc(12*var(--u))] text-white/90">{unit}</span> : null}
      </span>
    </Link>
  );
}

// ------------------------------------------------------------------ battery over time

const DAY = 24 * 3600_000;
const TICKS = 6;

/** Size of an element that may only appear later, through a callback ref. */
function useSize() {
  const [size, set] = useState({ w: 0, h: 0 });
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => set({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** Smooth path through the points that never overshoots them (monotone cubic). */
function smooth(p: { x: number; y: number }[]): string {
  const n = p.length;
  const slope = p.slice(1).map((q, i) => (q.y - p[i].y) / (q.x - p[i].x || 1));
  const m = p.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    const [a, b] = [slope[i - 1], slope[i]];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  let out = `M${p[0].x.toFixed(1)} ${p[0].y.toFixed(1)}`;
  for (let i = 1; i < n; i++) {
    const h = (p[i].x - p[i - 1].x) / 3;
    out += `C${(p[i - 1].x + h).toFixed(1)} ${(p[i - 1].y + m[i - 1] * h).toFixed(1)} ${(p[i].x - h).toFixed(1)} ${(p[i].y - m[i] * h).toFixed(1)} ${p[i].x.toFixed(1)} ${p[i].y.toFixed(1)}`;
  }
  return out;
}

/**
 * Battery level over the last five days, or over everything recorded while that is less.
 * Six ticks share the width: level on top, the curve, then the day or the time.
 */
function SocForecast({ report, soc, readAt }: { report: HistoryReport | null; soc: number | null; readAt: number | null }) {
  const loc = useI18n();
  const { fmt, t } = loc;
  const id = useId();
  const [box, { w, h }] = useSize();
  /** The reading under the mouse or finger, by its time. */
  const [picked, setPicked] = useState<number | null>(null);
  const view = useMemo(() => {
    const all = report?.socSeries ?? [];
    const last = all[all.length - 1];
    const pts = soc !== null && readAt !== null && (!last || readAt > last.t) ? [...all, { t: readAt, soc }] : all;
    if (pts.length < 2) return null;
    const end = pts[pts.length - 1].t;
    const start = Math.max(pts[0].t, end - (TICKS - 1) * DAY);
    const step = (end - start) / (TICKS - 1);
    if (step <= 0) return null;
    const at = (t: number) => pts.findLast((p) => p.t <= t)?.soc ?? pts[0].soc;
    const ticks = Array.from({ length: TICKS }, (_, i) => {
      const t = i === TICKS - 1 ? end : start + i * step;
      const busy = <T extends { start: number; end: number }>(list: T[]) => list.some((x) => x.end > t - step && x.start <= t);
      return { t, soc: at(t), charged: busy(report?.charges ?? []), drove: busy(report?.trips ?? []) };
    });
    // At most 120 points: the last reading of each slice of time.
    const slices = new Map<number, { t: number; soc: number }>();
    for (const p of pts) if (p.t > start) slices.set(Math.floor(((p.t - start) / (end - start)) * 120), p);
    return { start, end, step, ticks, line: [{ t: start, soc: at(start) }, ...slices.values()] };
  }, [report, soc, readAt]);

  // A finger leaves the details open when lifted; touching anywhere else closes them.
  const wave = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (picked === null) return;
    const close = (e: Event) => {
      if (!wave.current?.contains(e.target as Node)) setPicked(null);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [picked]);

  if (!view)
    return (
      <div className="forecast">
        <p className="lcard px-5 py-4 text-sm">{report ? t("The battery chart appears after a few readings of the car.", "O gráfico da bateria aparece depois de algumas leituras do carro.") : t("Loading the battery history…", "A carregar o histórico da bateria…")}</p>
      </div>
    );

  const levels = view.line.map((p) => p.soc);
  const mid = (Math.max(...levels) + Math.min(...levels)) / 2;
  const span = Math.max(30, Math.max(...levels) - Math.min(...levels));
  const x = (t: number) => ((t - view.start) / (view.end - view.start)) * w;
  const y = (v: number) => h * (0.32 - ((v - mid) / span) * 0.46);
  const line = w ? smooth(view.line.map((p) => ({ x: x(p.t), y: y(p.soc) }))) : "";
  // The "short" weekday is still the whole word in pt-PT ("segunda"), too wide for six labels on a phone.
  const weekday = (t: number, long: boolean) => {
    const name = loc.date(t, { weekday: "long" }).replace("-feira", "");
    return long ? name : name.slice(0, 3);
  };
  const label = (t: number, long: boolean) =>
    view.step >= DAY * 0.99
      ? weekday(t, long)
      : view.end - view.start > DAY
        ? `${weekday(t, long)} ${new Date(t).getHours()}h`
        : loc.time(t);

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const t = view.start + ((e.clientX - e.currentTarget.getBoundingClientRect().left) / w) * (view.end - view.start);
    setPicked(view.line.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a)).t);
  };
  const point = view.line.find((p) => p.t === picked) ?? null;
  const during = <T extends { start: number; end: number }>(list: T[] | undefined) => (point ? list?.find((x) => x.start <= point.t && x.end >= point.t) : undefined);
  const charge = during(report?.charges);
  const trip = during(report?.trips);

  return (
    <section className="forecast" aria-label={t("Battery over time", "Bateria ao longo do tempo")}>
      <ol className="temps">
        {view.ticks.map((k, i) => (
          <li key={i} className="tabular a-rise" style={d(0.2 + i * 0.07)}>
            {fmt(k.soc, "", 0)}%
            {k.charged ? <IconBolt aria-hidden={false} aria-label={t("Charged", "Carregou")} /> : k.drove ? <IconRoute aria-hidden={false} aria-label={t("Trip", "Viagem")} /> : null}
          </li>
        ))}
      </ol>
      <div
        ref={wave}
        className="wave"
        onPointerDown={pick}
        onPointerMove={pick}
        onPointerLeave={(e) => e.pointerType === "mouse" && setPicked(null)}
        onPointerCancel={() => setPicked(null)}
      >
        <div ref={box} className="h-full">
          {w ? (
            <svg width={w} height={h} className="block overflow-visible" role="img" aria-label={t(`Battery: ${view.ticks.map((k) => `${label(k.t, true)} ${fmt(k.soc, "%", 0)}`).join(", ")}`, `Bateria: ${view.ticks.map((k) => `${label(k.t, true)} ${fmt(k.soc, "%", 0)}`).join(", ")}`)}>
              <defs>
                <linearGradient id={`${id}g`} gradientUnits="userSpaceOnUse" x1="0" x2={w} y1="0" y2="0">
                  <stop stopColor="#fff" stopOpacity="0.55" />
                  <stop offset="0.5" stopColor="#fff" stopOpacity="0.85" />
                  <stop offset="1" stopColor="#fff" />
                </linearGradient>
                <linearGradient id={`${id}f`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2={h}>
                  <stop stopColor="#fff" stopOpacity="0.42" />
                  <stop offset="1" stopColor="#fff" stopOpacity="0" />
                </linearGradient>
                <clipPath id={`${id}c`}>
                  <rect className="wfill" y={-20} width={w} height={h + 20} />
                </clipPath>
              </defs>
              <path d={`${line}V${h}H0Z`} fill={`url(#${id}f)`} clipPath={`url(#${id}c)`} />
              {[
                [6.2, 0.17],
                [4.6, 0.26],
                [3.4, 1],
              ].map(([width, opacity]) => (
                <path key={width} d={line} pathLength={1} className="wline" fill="none" stroke={`url(#${id}g)`} strokeWidth={width} strokeOpacity={opacity} strokeLinejoin="round" />
              ))}
              {point ? (
                <g>
                  <line x1={x(point.t)} x2={x(point.t)} y1={0} y2={h} stroke="#fff" strokeOpacity={0.55} />
                  <circle cx={x(point.t)} cy={y(point.soc)} r={6} fill="#fff" stroke="#04121b" strokeWidth={2} />
                </g>
              ) : null}
            </svg>
          ) : null}
        </div>
        {point ? (
          <div className="wave-tip pop tabular" role="status" style={{ left: `clamp(var(--tip) / 2, ${x(point.t).toFixed(1)}px, 100% - var(--tip) / 2)` }}>
            <span className="block text-ink-2">
              {loc.date(point.t, { weekday: "long", day: "numeric", month: "short" }).replace("-feira", "").replace(".", "")}, {loc.time(point.t)}
            </span>
            <span className="block text-base font-semibold">{fmt(point.soc, "", 0)}%</span>
            {charge ? <span className="block">{t(`Charging: from ${fmt(charge.socStart, "", 0)}% to ${fmt(charge.socEnd, "", 0)}%`, `A carregar: de ${fmt(charge.socStart, "", 0)}% a ${fmt(charge.socEnd, "", 0)}%`)}</span> : trip ? <span className="block">{t(`On the road: ${fmt(trip.km, "km")}`, `Em viagem: ${fmt(trip.km, "km")}`)}</span> : null}
          </div>
        ) : null}
      </div>
      <ol className="days" aria-hidden>
        {view.ticks.map((k, i) => (
          <li key={i} className={`a-rise first-letter:uppercase ${i === TICKS - 1 ? "on" : ""}`} style={d(1 + i * 0.055)}>
            <span className="hidden desk:inline">{label(k.t, true)}</span>
            <span className="desk:hidden">{label(k.t, false)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
