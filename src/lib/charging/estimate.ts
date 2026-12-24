import { LOCALE, pair, type Lang } from "../i18n/lang.ts";

/**
 * When a charge in progress reaches 80 % and 100 %, and how long one would take if it started now. Pure calculation:
 * it only uses readings the dashboard already has, never asks for new ones. See docs/historico.md, "Estimativa da carga".
 */

const MIN = 60_000;
const HOUR = 60 * MIN;

/** Below this the car says it is charging but nothing useful goes into the battery. */
const MIN_POWER_KW = 0.3;
/** While charging the car is read every 5 min: older than this means readings were missed. */
export const STALE_MS = 20 * MIN;
/** How far back the measured rate looks: old enough to average the 1 % steps, recent enough to follow changes. */
const WINDOW_MS = 90 * MIN;
/** A gap between readings longer than this is not the same charge seen continuously. */
const GAP_MS = 75 * MIN;
/** Our speed may differ from the one in BYD's remaining time by this factor; beyond it, BYD's is used. */
const BYD_SLACK = 1.3;
const MEASURE_MIN_MS = 10 * MIN;
/** A level first seen after a longer gap than this may have been reached well before: not a time to measure from. */
const SHARP_MS = 11 * MIN;

/**
 * Most power the battery accepts at each level, as a multiple of its capacity (1 = full in an hour).
 * Shape of the published estimate for the ATTO 2 45,1 kWh (evkx.net), lower in the last 2 % where the
 * cells are balanced. A home charge is far below it until the very end; a fast one follows it down.
 */
const LIMIT: [soc: number, c: number][] = [
  [0, 0.65],
  [10, 1.45],
  [25, 1.4],
  [40, 1.2],
  [60, 1],
  [80, 0.88],
  [90, 0.55],
  [95, 0.4],
  [98, 0.25],
  [99, 0.12],
  [100, 0.05],
];

function limitAt(soc: number): number {
  for (let i = 1; i < LIMIT.length; i++) {
    const [s1, c1] = LIMIT[i];
    if (soc > s1) continue;
    const [s0, c0] = LIMIT[i - 1];
    return c0 + ((c1 - c0) * (Math.max(soc, s0) - s0)) / (s1 - s0);
  }
  return LIMIT[LIMIT.length - 1][1];
}

export interface Level {
  t: number;
  soc: number;
  charging?: boolean | null;
  /** The first reading after Modo Viagem: what came before says nothing about this charge. */
  afterGap?: boolean;
}

export interface ChargeInput {
  /** Battery level in the last reading (BYD gives whole numbers). */
  soc: number | null;
  /** When the car took that reading (ms). */
  readAt: number;
  /** Power entering the battery, or null when BYD doesn't say. */
  powerKw: number | null;
  capacityKwh: number | null;
  /** False when the capacity is only a default, not this model's. */
  capacityKnown: boolean;
  /** BYD's own minutes to a full charge. */
  bydMinutes: number | null;
  /** Charge limit set in the car, when BYD reports one. */
  limitSoc: number | null;
  /** Saved levels, oldest first; charging is false in a reading that saw the car not charging. */
  series: Level[];
}

export interface ChargeTarget {
  soc: number;
  /** Estimated time (ms); null when already reached. */
  at: number | null;
}

export type ChargeEstimate =
  | { kind: "none"; reason: "no-data" | "no-power" }
  | {
      kind: "ok";
      targets: ChargeTarget[];
      /** What the speed came from: measured level rise, power, both, or BYD's own remaining time. */
      basis: "measured" | "power" | "both" | "byd";
      ratePerHour: number;
      /** The target is not a full battery, but the limit set in the car. */
      limited: boolean;
      /** The two ways of measuring disagree, so the slower one was used. */
      rough: boolean;
      /** Fast charge: the last part depends a lot on the charger and on the battery temperature. */
      fast: boolean;
    };

/** Only what is left after the last reading that saw the car not charging: an earlier charge is another one. */
function currentCharge(series: Level[]): Level[] {
  return series.slice(series.findLastIndex((p) => p.charging === false) + 1);
}

/** Much longer without a new level than the power explains: the charge was stopped in between. */
const paused = (ms: number, gain: number, expected: number | null) => expected !== null && ms > 2.5 * (gain / expected) * HOUR + 10 * MIN;

/** The first reading at each new level of the charge in progress, oldest first. */
function rises(series: Level[], expected: number | null): Level[] {
  const out: Level[] = [];
  for (let i = series.length - 1; i > 0; i--) {
    const [prev, cur] = [series[i - 1], series[i]];
    if (prev.soc > cur.soc || cur.t - prev.t > GAP_MS) break;
    if (prev.soc === cur.soc || cur.t - prev.t > SHARP_MS) continue;
    // The next new level, or for the newest one the last reading, where at most 1 % more can be hidden.
    const next = out[0] ?? { t: series[series.length - 1].t, soc: cur.soc + 1 };
    if (paused(next.t - cur.t, next.soc - cur.soc, expected)) break;
    out.unshift(cur);
  }
  return out;
}

/** % per hour seen in the readings, or null while there are too few. */
function measure(steps: Level[], readAt: number): { rate: number; gain: number; span: number } | null {
  const last = steps[steps.length - 1];
  if (!last) return null;
  const first = steps.find((p) => p.t >= last.t - WINDOW_MS) ?? last;
  const gain = last.soc - first.soc;
  if (gain < 2 || last.t - first.t < MEASURE_MIN_MS) return null;
  // Long at the same level since the last step: it has slowed down, whatever came before.
  const rate = Math.min(gain / (last.t - first.t), (gain + 1) / (readAt - first.t)) * HOUR;
  return { rate, gain, span: last.t - first.t };
}

export function estimateCharge(input: ChargeInput): ChargeEstimate {
  const { soc, readAt, capacityKwh, capacityKnown } = input;
  if (soc === null || soc < 0 || soc > 100 || !Number.isFinite(readAt)) return { kind: "none", reason: "no-data" };
  const known = input.series.filter((p) => p.t <= readAt);
  const series = currentCharge(known.slice(Math.max(0, known.findLastIndex((p) => p.afterGap))).filter((p) => p.t < readAt));
  series.push({ t: readAt, soc });

  const power = input.powerKw;
  if (power !== null && power < MIN_POWER_KW) return { kind: "none", reason: "no-power" };
  const byPower = power !== null && capacityKwh ? (power / capacityKwh) * 100 : null;
  const steps = rises(series, byPower);
  const seen = measure(steps, readAt);
  const byByd = input.bydMinutes && input.bydMinutes > 0 && soc < 100 ? ((100 - soc) / input.bydMinutes) * 60 : null;

  let rate: number;
  let basis: "measured" | "power" | "both" | "byd";
  let rough = false;
  if (seen && byPower !== null && capacityKnown) {
    // Whole-number levels make short measurements coarse: the more it rose, and for longer, the more it weighs.
    const w = Math.min(0.8, seen.gain / 10) * Math.min(1, seen.span / (45 * MIN));
    const ratio = seen.rate / byPower;
    const slack = 0.15 + 1 / seen.gain;
    rough = ratio < 1 - slack || ratio > 1 + slack;
    rate = rough ? Math.min(seen.rate, byPower) : w * seen.rate + (1 - w) * byPower;
    basis = "both";
  } else if (seen) {
    rate = seen.rate;
    basis = "measured";
  } else if (byPower !== null && capacityKnown) {
    rate = byPower;
    basis = "power";
  } else if (byByd !== null) {
    rate = byByd;
    basis = "byd";
  } else if (byPower !== null) {
    rate = byPower;
    basis = "power";
    rough = true;
  } else return { kind: "none", reason: "no-data" };

  // BYD's own time comes from the car. Far from it, the mistake is more likely to be here.
  if (byByd !== null && (rate < byByd / BYD_SLACK || rate > byByd * BYD_SLACK)) {
    rate = byByd;
    basis = "byd";
    rough = false;
  }

  // Part of the next 1 % is already in: count it from the moment the level last changed.
  const step = steps[steps.length - 1];
  const from = soc + (step && step.soc === soc ? Math.min(0.9, (rate * (readAt - step.t)) / HOUR) : 0);

  // Already faster than the curve here (another model, a warm battery): keep its shape, raise its height.
  const scale = Math.max(1, rate / (limitAt(from) * 100));
  const goals = goalsFor(input.limitSoc);
  const targets = goals.map((t) => ({ soc: t, at: soc >= t ? null : readAt + hoursTo(from, t, rate, scale) * HOUR }));
  return { kind: "ok", targets, basis, ratePerHour: rate, limited: goals[goals.length - 1] < 100, rough, fast: rate > FAST_RATE };
}

/** From this speed (% per hour) the last part depends a lot on the charger and on the battery temperature. */
const FAST_RATE = 50;

/** The levels to show: 80 % and 100 %, or the limit set in the car instead of the 100 %. */
function goalsFor(limitSoc: number | null): number[] {
  const limit = limitSoc !== null && limitSoc > 0 && limitSoc < 100 ? limitSoc : 100;
  return [...(limit > 80 ? [80] : []), limit];
}

/** Hours from one level to another at this speed, slowed by what the battery accepts on the way (`scale` raises that curve). */
function hoursTo(from: number, to: number, rate: number, scale: number): number {
  let hours = 0;
  for (let s = from; s < to; ) {
    const step = Math.min(0.25, to - s);
    hours += step / Math.min(rate, limitAt(s + step / 2) * scale * 100);
    s += step;
  }
  return hours;
}

// ------------------------------------------------------------ a charge that is not happening

/** Battery powers (kW) a simulation accepts: below it nothing useful goes in, above it no car of BYD's charges. */
export const SIM_KW = { min: 0.5, max: 200 } as const;

/** Usual powers of sockets and chargers, for the minus and plus buttons. */
const COMMON_KW = [0.5, 1, 1.5, 2.3, 3.7, 7.4, 11, 22, 50, 100, 150, 200];
/** An ordinary socket: where plus starts when there is no power yet. */
const SOCKET_KW = 2.3;

export const validPower = (kw: number | null | undefined): kw is number => typeof kw === "number" && kw >= SIM_KW.min && kw <= SIM_KW.max;

/** What was typed ("7,4" or "7.4") as a number, or null when it isn't one. */
export function parsePower(text: string): number | null {
  const s = text.trim().replace(",", ".");
  return /^(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : null;
}

/** The next usual power above (1) or below (-1) this one; null when there is none. */
export function nextPower(kw: number | null, dir: 1 | -1): number | null {
  if (kw === null) return dir === 1 ? SOCKET_KW : null;
  return (dir === 1 ? COMMON_KW.find((p) => p > kw) : COMMON_KW.findLast((p) => p < kw)) ?? null;
}

export interface ChargeSimulation {
  /** Time to each level (ms); null when already reached. */
  targets: { soc: number; ms: number | null }[];
  /** The last target is the limit set in the car. */
  limited: boolean;
  fast: boolean;
}

/** How long a charge started at this level would take with this power into the battery; null when it can't be said. */
export function simulateCharge(input: { soc: number | null; powerKw: number | null; capacityKwh: number | null; limitSoc: number | null }): ChargeSimulation | null {
  const { soc, powerKw, capacityKwh } = input;
  if (soc === null || !(soc >= 0 && soc <= 100) || !validPower(powerKw) || !capacityKwh || !(capacityKwh > 0)) return null;
  const rate = (powerKw / capacityKwh) * 100;
  const goals = goalsFor(input.limitSoc);
  // Unlike in a real charge, nothing shows that this battery takes more than the curve: it is never raised.
  const targets = goals.map((t) => ({ soc: t, ms: soc >= t ? null : hoursTo(soc, t, rate, 1) * HOUR }));
  return { targets, limited: goals[goals.length - 1] < 100, fast: rate > FAST_RATE };
}

/** "7 h 20 min", rounded to 5 min like the clock; whole hours from a day on. */
export function duration(ms: number): string {
  if (ms >= 23.95 * HOUR) return `${Math.round(ms / HOUR)} h`;
  const min = Math.max(5, Math.round(ms / (5 * MIN)) * 5);
  const h = Math.floor(min / 60);
  return [h ? `${h} h` : "", min % 60 ? `${min % 60} min` : ""].filter(Boolean).join(" ");
}

const parts = (t: number, timeZone?: string) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(t);

/** "18:32" today, with the day otherwise. Rounded to 5 min: more would look more exact than it is. */
export function clock(at: number, now: number, lang: Lang, timeZone?: string): { time: string; day: string | null } {
  const t = Math.round(at / (5 * MIN)) * 5 * MIN;
  const time = new Date(t).toLocaleTimeString(LOCALE[lang], { hour: "2-digit", minute: "2-digit", timeZone });
  const today = parts(now, timeZone);
  const key = parts(t, timeZone);
  if (key === today) return { time, day: null };
  const days = Math.round((Date.parse(key) - Date.parse(today)) / (24 * HOUR));
  if (days === 1) return { time, day: pair("tomorrow", "amanhã")[lang] };
  if (days === -1) return { time, day: pair("yesterday", "ontem")[lang] };
  return { time, day: new Date(t).toLocaleDateString(LOCALE[lang], { weekday: "short", day: "numeric", timeZone }).replace(".", "") };
}
