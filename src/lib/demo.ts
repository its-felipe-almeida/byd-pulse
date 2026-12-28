import { estimateCharge } from "./charging/estimate.ts";
import type { PeriodStats } from "./history/types.ts";

/**
 * The made-up car of the public page: 30 days of trips and charges. Always the same, because the server and the
 * browser have to draw the same page, so its dates are fixed too and written in local time.
 */

const MIN = 60_000;
const CAPACITY = 60.5;
const PER_100_KM = 14.2;
export const DEMO_PRICE = 0.16;
const POWER = 7.2;
const INSIDE = 19;
const KM_PER_PERCENT = 4.15;

/** A Thursday, at 15:20, with the car charging. */
const at = (daysAgo: number, hour: number, minute = 0) => new Date(2026, 11, 17 - daysAgo, hour, minute).getTime();
const two = (n: number) => String(n).padStart(2, "0");
const keyOf = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};
const round = (n: number, digits = 1) => Math.round(n * 10 ** digits) / 10 ** digits;

function build() {
  let soc = 62;
  const readings: { t: number; soc: number; charging: boolean }[] = [];
  const trips: { start: number; end: number; km: number }[] = [];
  const charges: { start: number; end: number; socStart: number; socEnd: number }[] = [];
  const days = new Map<string, PeriodStats>();
  const day = (t: number) => {
    const key = keyOf(t);
    const d = days.get(key) ?? { key, km: 0, kwhUsed: 0, kwhCharged: 0, charges: 0, trips: 0, kwhPer100: null, cost: null };
    days.set(key, d);
    return d;
  };
  const read = (t: number, charging = false) => readings.push({ t, soc: Math.round(soc), charging });

  const drive = (start: number, km: number, minutes: number) => {
    read(start);
    const steps = Math.round(minutes / 5);
    for (let i = 1; i <= steps; i++) {
      soc -= ((km / steps) * PER_100_KM) / CAPACITY;
      read(start + i * 5 * MIN);
    }
    trips.push({ start, end: start + steps * 5 * MIN, km });
    const d = day(start);
    const kwh = (km * PER_100_KM) / 100;
    d.km += km;
    d.kwhUsed += kwh;
    d.trips++;
    d.cost = (d.cost ?? 0) + kwh * DEMO_PRICE;
  };
  /** Until this level or this time, whichever comes first. */
  const charge = (start: number, level: number, until = Infinity) => {
    const from = soc;
    let t = start;
    read(t, true);
    while (soc < level && t < until) {
      t += 5 * MIN;
      soc += ((POWER * 5) / 60 / CAPACITY) * 100;
      read(t, true);
    }
    charges.push({ start, end: t, socStart: Math.round(from), socEnd: Math.round(soc) });
    const d = day(start);
    d.kwhCharged += ((soc - from) / 100) * CAPACITY;
    d.charges++;
  };

  for (let ago = 29; ago >= 0; ago--) {
    const weekday = new Date(at(ago, 12)).getDay();
    // Different every day, but the same in every visit.
    const vary = (ago * 7) % 5;
    if (weekday === 0) {
      if (vary > 1) drive(at(ago, 11, 10), 24 + vary * 4, 40);
    } else if (weekday === 6) {
      drive(at(ago, 10, 30), 31 + vary * 6, 45);
      drive(at(ago, 17, 40), 31 + vary * 6, 50);
    } else {
      drive(at(ago, 8, 10), 17.5 + vary * 0.8, 25);
      if (ago > 0) drive(at(ago, 18, 5), 18.2 + vary, 35);
    }
    if (ago > 0) {
      if (soc < 45) charge(at(ago, 21), 85);
      else read(at(ago, 22));
    }
  }
  charge(at(0, 14, 10), 100, at(0, 15, 20));

  for (const d of days.values()) {
    d.km = round(d.km);
    d.kwhUsed = round(d.kwhUsed);
    d.kwhCharged = round(d.kwhCharged);
    d.cost = d.cost === null ? null : round(d.cost, 2);
    d.kwhPer100 = PER_100_KM;
  }
  const list = [...days.values()];
  const sum = (field: "km" | "kwhUsed" | "kwhCharged" | "trips" | "charges" | "cost") => list.reduce((n, d) => n + (d[field] ?? 0), 0);
  const now = at(0, 15, 20);
  const level = Math.round(soc);
  const socSeries = readings.filter((r) => r.t >= at(13, 0));
  const estimate = estimateCharge({ soc: level, readAt: now, powerKw: POWER, capacityKwh: CAPACITY, capacityKnown: true, bydMinutes: null, limitSoc: null, series: socSeries });
  return {
    name: "Dolphin",
    insideC: INSIDE,
    now,
    soc: level,
    rangeKm: Math.round(level * KM_PER_PERCENT),
    powerKw: POWER,
    /** The rest of what BYD sends about it, with BYD's own codes. */
    realtime: {
      ...Object.fromEntries(["leftFront", "rightFront", "leftRear", "rightRear"].flatMap((k) => [[`${k}Door`, 0], [`${k}DoorLock`, 2], [`${k}Window`, 1], [`${k}Tirepressure`, k === "rightRear" ? 2.4 : 2.5]])),
      backCover: 0,
      forehold: 0,
      tirepressureSystem: 0,
      tempInCar: INSIDE,
      mainSettingTempNew: 21,
      airRunState: 1,
      mainSeatHeatState: 2,
      copilotSeatHeatState: 1,
    },
    /** When it reaches 80 % and 100 %, worked out as in the dashboard. */
    targets: estimate.kind === "ok" ? estimate.targets : [],
    report: { socSeries, trips, charges },
    days: list,
    dayKeys: Array.from({ length: 30 }, (_, i) => keyOf(at(29 - i, 12))),
    totals: { km: round(sum("km")), kwhUsed: round(sum("kwhUsed")), kwhPer100: PER_100_KM, kwhCharged: round(sum("kwhCharged")), cost: round(sum("cost"), 2), costPer100: round(PER_100_KM * DEMO_PRICE, 2), trips: sum("trips"), charges: sum("charges") },
  };
}

export const DEMO = build();
