"use client";

import type { Said } from "@/lib/i18n/message";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Json, VehicleOverview } from "@/lib/byd/types";
import type { HistoryReport } from "@/lib/history/types";
import { chargeLimit, chargeStatus, num, str } from "@/lib/format";
import type { I18n } from "@/lib/i18n";
import { ChargeEta, doneClock, useChargeView } from "./charge-eta";
import { BatteryCurve } from "./battery-curve";
import { ChargeSimulator } from "./charge-simulator";
import { saveHeroHeight } from "./hero-boot";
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

/** First screen of the "Home" page: the car's state in words, its battery over time and four cards. */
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
  /** Travel Mode is on: said here so that nobody forgets it. */
  travelling: boolean;
  error: Said | null;
  onRetry: () => void;
}) {
  const loc = useI18n();
  const { fmt, say, t, timeAgo } = loc;
  const s = readState(data);
  const admin = useAdminHint();
  const charge = useChargeView(data, report);
  const [line1, line2] = data ? headline(s, summary.locked, doneClock(charge, loc), loc) : error ? [t("No data", "Sem dados"), t("from the car", "do carro")] : [t("Connecting", "A conectar"), t("to your car", "ao teu carro")];
  const first = data ? 0.1 : 0.56;
  const texts = useRef<HTMLDivElement>(null);
  // The last texts come a moment after the data, and some only when the car has answered: the room is kept until then.
  const complete = !!data && !!report && !loading;
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (settled) {
      if (texts.current) saveHeroHeight(texts.current.offsetHeight);
      return;
    }
    if (!complete) return;
    const id = setTimeout(() => setSettled(true), 500);
    return () => clearTimeout(id);
  }, [complete, settled]);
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
      <div ref={texts} className={settled || error ? "hero" : "hero hero-wait"}>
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

      <BatteryCurve report={report} soc={s.soc} readAt={data ? readAt(data) : null} />

      <div className="rail">
        <section className="lcard big photo on-dark sheen a-card order-2 desk:order-none" style={d(0.25)}>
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
          delay={0.37}
          small={t("Last trip", "Última viagem")}
          title={trip ? dayAndTime(trip.start, loc) : t("No trips", "Sem viagens")}
          sub={trip ? timeAgo(trip.end) : t("They appear here after you drive", "Aparecem aqui depois de conduzires")}
          value={trip ? fmt(trip.km, "", trip.km < 100 ? 1 : 0) : null}
          unit="km"
          icon={<IconRoute />}
        />
        <RowCard
          href="/history"
          delay={0.48}
          small={t("Consumption", "Consumo")}
          title={t("Last 50 km", "Últimos 50 km")}
          sub={s.lifetime !== null ? t(`Overall average ${fmt(s.lifetime)}`, `Média geral ${fmt(s.lifetime)}`) : t("BYD's average", "Média da BYD")}
          value={s.last50 !== null ? fmt(s.last50) : null}
          unit="kWh/100km"
          icon={<IconLeaf />}
        />
        <RowCard
          href="#details"
          delay={0.59}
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
        className="a-rise absolute bottom-[calc(36*var(--u))] left-[calc(126*var(--u))] hidden items-center gap-2 text-[calc(14*var(--u))] font-medium hover:underline desk:flex"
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
        <span className="block text-[calc(13*var(--u))] text-ink-2">{small}</span>
        <span className="mt-[calc(5*var(--u))] block truncate text-[calc(17.5*var(--u))] font-semibold tracking-[-0.02em]">{title}</span>
        <span className="mt-[calc(9*var(--u))] block text-[calc(13*var(--u))] leading-tight text-ink-2">{sub}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end">
        <span className="tabular flex items-center gap-[calc(9*var(--u))] text-[calc(33*var(--u))] leading-none tracking-[-0.03em] [&_svg]:h-[calc(23*var(--u))] [&_svg]:w-[calc(23*var(--u))]">
          {value ?? "—"}
          {icon}
        </span>
        {value ? <span className="mt-[calc(7*var(--u))] text-[calc(12*var(--u))] text-ink-2">{unit}</span> : null}
      </span>
    </Link>
  );
}
