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

/** Interpret BYD charge state codes (realtime chargingState / homePage chargingState). */
export function chargeStatus(rt: Json | null, ch: Json | null): ChargeStatus {
  const state = num(ch?.chargingState ?? rt?.chargingState ?? rt?.chargeState);
  const wait = num(ch?.waitStatus ?? rt?.waitStatus);
  const connected = num(ch?.connectState);
  if (state === 1) return "charging";
  if (state === 9 || wait === 1) return "scheduled";
  if (connected === 1) return "plugged";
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
