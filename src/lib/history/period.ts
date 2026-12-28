import { LOCALE, pair, type Lang } from "../i18n/lang.ts";
import type { ChargeSession, PeriodStats, Trip } from "./types";

/** A slice of the history: everything, one calendar month or one Monday-to-Sunday week. */
export type PeriodKind = "all" | "month" | "week";

export interface PeriodInfo {
  /** "all", "m:2026-12" or "w:2026-12-21" (the week's Monday). */
  id: string;
  kind: PeriodKind;
  /** First and last day (YYYY-MM-DD, inclusive); null for "all". */
  from: string | null;
  to: string | null;
}

export type BreakdownKind = "month" | "week" | "day";

const MONTHS: Record<Lang, string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  pt: ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"],
};
const WEEKDAYS: Record<Lang, string[]> = {
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  pt: ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"],
};

/** Making a formatter is slow, and a report asks for the day of every reading. */
const formatters = new Map<string, Intl.DateTimeFormat>();

export function dayKey(t: number, timeZone: string): string {
  let f = formatters.get(timeZone);
  if (!f) formatters.set(timeZone, (f = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })));
  return f.format(t);
}

function toUtc(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d ?? 1));
}

function fromUtc(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(key: string, n: number): string {
  const d = toUtc(key);
  d.setUTCDate(d.getUTCDate() + n);
  return fromUtc(d);
}

/** Monday of the week that holds the day. */
export function weekStart(key: string): string {
  const wd = toUtc(key).getUTCDay(); // 0 = Sunday
  return addDays(key, -((wd + 6) % 7));
}

export function parsePeriod(id: string | null | undefined): PeriodInfo {
  const m = /^m:(\d{4}-\d{2})$/.exec(id ?? "");
  if (m) {
    const from = `${m[1]}-01`;
    const next = toUtc(from);
    next.setUTCMonth(next.getUTCMonth() + 1);
    return { id: `m:${m[1]}`, kind: "month", from, to: addDays(fromUtc(next), -1) };
  }
  const w = /^w:(\d{4}-\d{2}-\d{2})$/.exec(id ?? "");
  if (w) {
    const from = weekStart(w[1]);
    return { id: `w:${from}`, kind: "week", from, to: addDays(from, 6) };
  }
  return { id: "all", kind: "all", from: null, to: null };
}

export function inPeriod(key: string, p: PeriodInfo): boolean {
  return (!p.from || key >= p.from) && (!p.to || key <= p.to);
}

/** Every day key from `from` to `to`, inclusive. */
export function dayRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let k = from; k <= to; k = addDays(k, 1)) out.push(k);
  return out;
}

const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

/** Sums trips and charges per key (month, week or day). */
export function aggregateBy(
  trips: Trip[],
  charges: ChargeSession[],
  keyOf: (t: number) => string,
): PeriodStats[] {
  const map = new Map<string, PeriodStats>();
  const get = (t: number) => {
    const key = keyOf(t);
    let p = map.get(key);
    if (!p) map.set(key, (p = { key, km: 0, kwhUsed: 0, kwhCharged: 0, charges: 0, trips: 0, kwhPer100: null, cost: null }));
    return p;
  };
  for (const t of trips) {
    const p = get(t.start);
    p.km += t.km;
    p.kwhUsed += t.kwh ?? 0;
    p.trips++;
    // Cost is what the trips cost: energy used × each trip's price (its own, or the default).
    if (t.cost !== null) p.cost = (p.cost ?? 0) + t.cost;
  }
  for (const c of charges) {
    const p = get(c.start);
    p.kwhCharged += c.kwh;
    p.charges++;
  }
  return [...map.values()]
    .map((p) => ({
      ...p,
      km: round(p.km, 1),
      kwhUsed: round(p.kwhUsed, 1),
      kwhCharged: round(p.kwhCharged, 1),
      kwhPer100: p.km >= 5 ? round((p.kwhUsed / p.km) * 100, 1) : null,
      cost: p.cost === null ? null : round(p.cost, 2),
    }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

// ------------------------------------------------------------ labels

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function monthLabel(month: string, lang: Lang, long = true): string {
  const [y, m] = month.split("-").map(Number);
  if (!long) return `${MONTHS[lang][m - 1]} ${y}`;
  return cap(new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(LOCALE[lang], { month: "long", year: "numeric", timeZone: "UTC" }));
}

/** "15–21 dez 2026" or "29 dez 2026 – 4 jan 2027". */
export function weekLabel(monday: string, lang: Lang): string {
  const a = toUtc(monday);
  const b = toUtc(addDays(monday, 6));
  const da = a.getUTCDate(), db = b.getUTCDate();
  const ma = MONTHS[lang][a.getUTCMonth()], mb = MONTHS[lang][b.getUTCMonth()];
  if (a.getUTCFullYear() !== b.getUTCFullYear()) return `${da} ${ma} ${a.getUTCFullYear()} – ${db} ${mb} ${b.getUTCFullYear()}`;
  if (ma !== mb) return `${da} ${ma} – ${db} ${mb} ${b.getUTCFullYear()}`;
  return `${da}–${db} ${mb} ${b.getUTCFullYear()}`;
}

/** "seg, 15 dez". */
export function dayLabel(key: string, lang: Lang): string {
  const d = toUtc(key);
  return `${WEEKDAYS[lang][d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[lang][d.getUTCMonth()]}`;
}

export function periodLabel(p: PeriodInfo, lang: Lang): string {
  if (p.kind === "month" && p.from) return monthLabel(p.from.slice(0, 7), lang);
  if (p.kind === "week" && p.from) return `${pair("Week of", "Semana de")[lang]} ${weekLabel(p.from, lang)}`;
  return pair("All history", "Todo o histórico")[lang];
}

export function breakdownLabel(kind: BreakdownKind, key: string, lang: Lang): string {
  if (kind === "month") return monthLabel(key, lang, false);
  if (kind === "week") return weekLabel(key, lang);
  return dayLabel(key, lang);
}
