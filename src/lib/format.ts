import type { Json } from "./byd/types";

/** Parse a BYD numeric field; "--", "", NaN and the given sentinels become null. */
export function num(value: unknown, opts: { negativeIsNull?: boolean } = {}): number | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === "number" ? value : Number(String(value).replace(",", ".").match(/-?\d+(\.\d+)?/)?.[0]);
  if (!Number.isFinite(n)) return null;
  if (opts.negativeIsNull && n < 0) return null;
  if (n === -129) return null; // BYD temperature sentinel
  return n;
}

const nf = new Intl.NumberFormat("pt-PT", { maximumFractionDigits: 1 });
export function fmt(value: number | null | undefined, unit = "", digits?: number): string {
  if (value === null || value === undefined) return "—";
  const f = digits === undefined ? nf : new Intl.NumberFormat("pt-PT", { maximumFractionDigits: digits, minimumFractionDigits: digits });
  return `${f.format(value)}${unit ? ` ${unit}` : ""}`;
}

/** BYD timestamps arrive as seconds, milliseconds or date strings. */
export function toDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === "" || value === 0) return null;
  if (typeof value === "number" || /^\d+$/.test(String(value))) {
    const n = Number(value);
    if (!n) return null;
    return new Date(n < 1e12 ? n * 1000 : n);
  }
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function fmtDate(value: unknown): string {
  const dateOnly = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
  if (dateOnly) {
    const [y, m, d] = (value as string).trim().split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("pt-PT");
  }
  const d = toDate(value);
  return d ? d.toLocaleString("pt-PT", { dateStyle: "short", timeStyle: "short" }) : "—";
}

export function timeAgo(value: unknown): string {
  const d = toDate(value);
  if (!d) return "—";
  const s = Math.round((Date.now() - d.getTime()) / 1000);
  if (s < 60) return "agora";
  if (s < 3600) return `há ${Math.round(s / 60)} min`;
  if (s < 86400) return `há ${Math.round(s / 3600)} h`;
  return `há ${Math.round(s / 86400)} d`;
}

/** A size in bytes, readable: "320 KB". */
export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toLocaleString("pt-PT", { maximumFractionDigits: 0 })} KB`;
  return `${(n / 1024 / 1024).toLocaleString("pt-PT", { maximumFractionDigits: 1 })} MB`;
}

export function str(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  return s && s !== "--" && s !== "N/A" ? s : null;
}

export function normalizeUnit(unit: unknown): string {
  return String(unit ?? "")
    .replace("kW·h", "kWh")
    .replace("度", "kWh")
    .replace("百公里", "100km");
}

// ---------------------------------------------------------------- enum labels

export const DOOR = (v: unknown) => (v === 1 ? "Aberta" : v === 0 ? "Fechada" : null);
export const LOCK = (v: unknown) => (v === 2 ? "Trancada" : v === 1 ? "Destrancada" : null);
export const WINDOW = (v: unknown) => (v === 2 ? "Aberta" : v === 1 ? "Fechada" : null);

export function seatLevel(v: unknown): string | null {
  return ({ 1: "Desligado", 2: "Baixo", 3: "Alto" } as Record<number, string>)[Number(v)] ?? null;
}

export function steeringHeat(v: unknown): string | null {
  const n = Number(v);
  if (n === -1 || n === 2) return "Ligado";
  if (n === 1) return "Desligado";
  return null;
}

export function powerGear(v: unknown): string | null {
  return ({ 1: "Desligado", 2: "A ligar", 3: "Ligado" } as Record<number, string>)[Number(v)] ?? null;
}

export function sentry(v: unknown): string | null {
  return ({ 2: "Ativo", 4: "Desativado" } as Record<number, string>)[Number(v)] ?? null;
}

export function tireUnit(v: unknown): string {
  return ({ 1: "bar", 2: "psi", 3: "kPa" } as Record<number, string>)[Number(v)] ?? "bar";
}

export type ChargeStatus = "charging" | "plugged" | "scheduled" | "idle" | "unknown";

/**
 * BYD's charge state code: 1 charging, 0/15 not, 9 scheduled. The car's own reading often has
 * chargingState -1 ("nothing to report") with the real value in chargeState, so -1 is skipped.
 */
export function chargeCode(rt: Json | null | undefined, ch: Json | null | undefined): number | null {
  for (const v of [ch?.chargingState, rt?.chargingState, rt?.chargeState]) {
    const n = num(v, { negativeIsNull: true });
    if (n !== null) return n;
  }
  return null;
}

/** Power entering the battery while charging, in kW: `gl` (W) is the exact value of what chargePower rounds. */
export function batteryPower(rt: Json | null, ch: Json | null): number | null {
  const shown = num(rt?.chargePower ?? ch?.chargePower, { negativeIsNull: true });
  const watts = num(rt?.gl);
  if (watts !== null && watts > 0 && (shown === null || Math.abs(watts / 1000 - shown) <= 0.15 * shown + 0.1)) return watts / 1000;
  if (shown !== null) return shown;
  // Negative while charging; -1 and -999 mean nothing to report.
  const rate = num(rt?.rate);
  return rate !== null && rate < -1 && rate > -999 ? -rate : null;
}

/** BYD's own time to a full charge, in minutes: the car's countdown, or the charging page's. */
export function bydMinutesLeft(rt: Json | null, ch: Json | null): number | null {
  for (const [hour, minute] of [
    [rt?.remainingHours, rt?.remainingMinutes],
    [ch?.fullHour, ch?.fullMinute],
    [rt?.fullHour, rt?.fullMinute],
  ]) {
    const h = num(hour, { negativeIsNull: true });
    const m = num(minute, { negativeIsNull: true });
    if ((h ?? 0) * 60 + (m ?? 0) > 0) return (h ?? 0) * 60 + (m ?? 0);
  }
  return null;
}

/** The charge limit set in the car (%), when BYD reports one. */
export function chargeLimit(rt: Json | null, ch: Json | null): number | null {
  const nested = Object.values(ch ?? {}).filter((v): v is Json => !!v && typeof v === "object" && !Array.isArray(v));
  for (const o of [ch, ...nested, rt]) {
    const n = num(o?.evSocLimit);
    if (n !== null && n > 0 && n <= 100) return n;
  }
  return null;
}

/**
 * Is the charging cable in? Only the realtime reading is trusted: the
 * charging endpoint's connectState turns 1 right after the car is woken up
 * by a request and back to 0 later, cable or not (seen 2026-12-21/22).
 * true / false, or null when the reading doesn't say.
 */
export function cablePlugged(rt: Json | null, ch: Json | null): boolean | null {
  if (chargeCode(rt, ch) === 1) return true;
  const c = num(rt?.connectState);
  if (c === 1) return true;
  if (c === 0 || c === -1) return false;
  return null;
}

/** Interpret BYD charge state codes (realtime chargingState / homePage chargingState). */
export function chargeStatus(rt: Json | null, ch: Json | null): ChargeStatus {
  const state = chargeCode(rt, ch);
  const wait = num(ch?.waitStatus ?? rt?.waitStatus);
  if (state === 1) return "charging";
  if (state === 9 || wait === 1) return "scheduled";
  if (cablePlugged(rt, ch) === true) return "plugged";
  if (state === 0 || state === 15) return "idle";
  return "unknown";
}

export const CHARGE_LABEL: Record<ChargeStatus, string> = {
  charging: "A carregar",
  plugged: "Ligado ao carregador",
  scheduled: "Carga agendada",
  idle: "Não está a carregar",
  unknown: "Sem informação",
};
