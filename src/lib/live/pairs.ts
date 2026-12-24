import { pair, type Pair as Text } from "../i18n/lang.ts";
import type { FieldChange, LiveEvent } from "./types";

/**
 * BYD sends some times as two fields, the hours and the minutes. A change in one of them alone means nothing
 * ("51 min" when 8 h 51 min are left), so events show both as one value.
 */
interface Pair {
  hour: string;
  minute: string;
  label: Text;
  /** "clock": a time of day (23:30). "left": a duration (8 h 51 min). */
  kind: "clock" | "left";
}
const TO_FULL = pair("Time to full charge", "Tempo até carga completa");
const CHARGE_START = pair("Scheduled charge start", "Início da carga agendada");
const PAIRS: Pair[] = [
  { hour: "fullHour", minute: "fullMinute", label: TO_FULL, kind: "left" },
  { hour: "remainingHours", minute: "remainingMinutes", label: TO_FULL, kind: "left" },
  { hour: "bookingChargingHour", minute: "bookingChargingMinute", label: CHARGE_START, kind: "clock" },
  { hour: "chargeStartTimeHour", minute: "chargeStartTimeMin", label: CHARGE_START, kind: "clock" },
];
const PAIR_OF = new Map(PAIRS.flatMap((p) => [[p.hour, p] as const, [p.minute, p] as const]));

type Fields = Record<string, unknown>;
/** A part of a time; null when missing or negative (BYD's "nothing to report"). */
function part(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
}
const partner = (key: string): string | null => {
  const p = PAIR_OF.get(key);
  return p ? (p.hour === key ? p.minute : p.hour) : null;
};

/** Notes in each half that changed alone the value of the half that did not. `known` has the last value of each field. */
export function notePairs(changes: FieldChange[], known: (section: FieldChange["section"], key: string) => unknown): FieldChange[] {
  return changes.map((c) => {
    const other = partner(c.key);
    if (!other || c.other !== undefined || changes.some((x) => x.section === c.section && x.key === other)) return c;
    const value = part(known(c.section, other));
    return value === null ? c : { ...c, other: value };
  });
}

/** The fields of one section in a stored payload: a poll has both sections, a BYD push only the car's own. */
function payload(raw: unknown, section: FieldChange["section"]): Fields {
  const r = raw as (Partial<Record<FieldChange["section"], Fields>> & { data?: { respondData?: Fields } }) | null | undefined;
  return r?.[section] ?? (section === "realtime" ? r?.data?.respondData : undefined) ?? {};
}

/** Events stored before the other half was noted: taken from their payload, or from the event before (oldest first). */
export function fillPairs(events: LiveEvent[]): LiveEvent[] {
  const last = new Map<string, unknown>();
  return events.map((ev) => {
    const id = (section: string, key: string) => `${ev.vin}|${section}|${key}`;
    for (const section of ["realtime", "charging"] as const) {
      const fields = payload(ev.raw, section);
      for (const key of PAIR_OF.keys()) if (part(fields[key]) !== null) last.set(id(section, key), fields[key]);
    }
    for (const c of ev.changes) if (PAIR_OF.has(c.key)) last.set(id(c.section, c.key), c.to);
    const changes = notePairs(ev.changes, (section, key) => last.get(id(section, key)));
    return changes.some((c, i) => c !== ev.changes[i]) ? { ...ev, changes } : ev;
  });
}

function show(kind: Pair["kind"], hour: unknown, minute: unknown): string {
  const [h, m] = [part(hour), part(minute)];
  if (h === null && m === null) return "—";
  if (kind === "clock") return `${h === null ? "?" : String(h).padStart(2, "0")}:${m === null ? "?" : String(m).padStart(2, "0")}`;
  if (h === null) return `? h ${m} min`;
  if (m === null) return `${h} h`;
  return h && m ? `${h} h ${m} min` : h ? `${h} h` : `${m} min`;
}

/** One row of the change list: the fields it covers, and the text when it is a time in two halves. */
export interface ChangeRow {
  change: FieldChange;
  text?: { label: Text; from: string; to: string };
}

/** The changes as people read them: the two halves of a time become one row. */
export function changeRows(changes: FieldChange[]): ChangeRow[] {
  const rows: ChangeRow[] = [];
  for (const c of changes) {
    const p = PAIR_OF.get(c.key);
    if (!p) {
      rows.push({ change: c });
      continue;
    }
    const half = (key: string) => changes.find((x) => x.section === c.section && x.key === key);
    const [h, m] = [half(p.hour), half(p.minute)];
    if (h && m && c !== (changes.indexOf(h) < changes.indexOf(m) ? h : m)) continue; // shown with its first half
    const value = (side: "from" | "to") => show(p.kind, h ? h[side] : m?.other, m ? m[side] : h?.other);
    const text = { label: p.label, from: value("from"), to: value("to") };
    // One reading brings the same time twice: the car's own and the charging page's.
    if (!rows.some((r) => r.text && r.text.label === text.label && r.text.from === text.from && r.text.to === text.to)) rows.push({ change: c, text });
  }
  return rows;
}
