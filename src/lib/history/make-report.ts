import { attachFixes, detectCharges, detectTrips, lastChargePower, narrowDepartures, normalize, type GpsFix, type ParkedCheck } from "./analytics.ts";
import type { Hidden } from "./gaps";
import { addDays, aggregateBy, dayKey, dayRange, inPeriod, parsePeriod, weekStart } from "./period.ts";
import { matchChargePrices, tripKey, type Prices } from "./price-keys.ts";
import type { HistoryReport, Snapshot } from "./types";

/** Everything the report is made from. report.ts brings it from what is stored; lib/demo-car.ts makes it up. */
export interface ReportInput {
  vin: string;
  periodId?: string | null;
  readings: Snapshot[];
  /** GPS replies that some readings missed. */
  fixes?: GpsFix[];
  checks?: ParkedCheck[];
  hidden?: Hidden;
  capacityKwh: number;
  capacitySource: HistoryReport["capacitySource"];
  /** The price per kWh in Settings; null when there is none. */
  price: number | null;
  tripPrices: Prices;
  chargePrices: Prices;
  currency: string;
  timeZone: string;
  collector: HistoryReport["collector"];
  now: number;
}

/** The report History and Home show, worked out from the readings. Pure calculation. */
export function makeReport(input: ReportInput): HistoryReport {
  const { vin, capacityKwh, capacitySource, price, timeZone, hidden = () => false, tripPrices: own, chargePrices } = input;
  const snaps = normalize(attachFixes(input.readings, input.fixes ?? []));
  // Detection runs on every saved reading (a trip or charge can cross a period's edge); the period only filters the result.
  const detected = detectCharges(snaps, capacityKwh, price, hidden);
  // Same rule as the trips below. A charge's price and a trip's price don't touch each other.
  const priceKeys = matchChargePrices(detected, chargePrices);
  const allCharges = detected.map((c) => {
    const key = priceKeys.get(c.start);
    if (key === undefined) return c;
    const p = chargePrices[key];
    return { ...c, key, priceKwh: p, ownPrice: true, cost: Math.round(c.kwh * p * 100) / 100 };
  });
  // A price set on a trip wins over the one in Settings, which is only the fallback. 0 (free charging) is a price.
  const allTrips = narrowDepartures(detectTrips(snaps, capacityKwh, price, hidden), snaps, input.checks ?? []).map((t) => {
    const key = tripKey(t.endOdoKm);
    const mine = key !== null && key in own ? own[key] : null;
    const p = mine ?? price;
    const cost = p === null || t.kwh === null ? null : Math.round(t.kwh * p * 100) / 100;
    return { ...t, key, priceKwh: p, ownPrice: mine !== null, cost };
  });
  const day = (t: number) => dayKey(t, timeZone);
  const period = parsePeriod(input.periodId);
  const charges = allCharges.filter((c) => inPeriod(day(c.start), period));
  const trips = allTrips.filter((t) => inPeriod(day(t.start), period));

  const starts = [...allTrips.map((t) => t.start), ...allCharges.map((c) => c.start)].map(day);
  const periods = {
    months: [...new Set(starts.map((k) => k.slice(0, 7)))].sort().reverse(),
    weeks: [...new Set(starts.map(weekStart))].sort().reverse(),
  };
  const today = day(input.now);
  const chartDays = period.from && period.to ? dayRange(period.from, period.to) : dayRange(addDays(today, -29), today);
  const days = aggregateBy(trips, charges, day).filter((d) => chartDays.includes(d.key));
  const months = aggregateBy(allTrips, allCharges, (t) => day(t).slice(0, 7));
  const breakdown =
    period.kind === "all"
      ? { kind: "month" as const, rows: months }
      : period.kind === "month"
        ? { kind: "week" as const, rows: aggregateBy(trips, charges, (t) => weekStart(day(t))) }
        : { kind: "day" as const, rows: aggregateBy(trips, charges, day) };
  const km = trips.reduce((s, t) => s + t.km, 0);
  const kwhUsed = trips.reduce((s, t) => s + (t.kwh ?? 0), 0);
  const kwhCharged = charges.reduce((s, c) => s + c.kwh, 0);
  const priced = trips.filter((t) => t.cost !== null);
  const cost = priced.length ? Math.round(priced.reduce((s, t) => s + (t.cost as number), 0) * 100) / 100 : null;
  const pricedKm = priced.reduce((s, t) => s + t.km, 0);
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const recent = addDays(today, -13);
  const socIn = (t: number) => (period.kind === "all" ? day(t) >= recent : inPeriod(day(t), period));

  return {
    vin,
    capacityKwh,
    capacitySource,
    pricePerKwh: price,
    currency: input.currency,
    since: snaps[0]?.t ?? null,
    snapshots: snaps.length,
    lastChargeKw: lastChargePower(snaps, detected, capacityKwh),
    charges: charges.reverse(),
    trips: trips.reverse(),
    days,
    months,
    totals: {
      km: r1(km),
      kwhUsed: r1(kwhUsed),
      kwhCharged: r1(kwhCharged),
      kwhPer100: km >= 5 ? r1((kwhUsed / km) * 100) : null,
      cost,
      costPer100: cost !== null && pricedKm >= 5 ? Math.round((cost / pricedKm) * 100 * 100) / 100 : null,
      charges: charges.length,
      trips: trips.length,
    },
    collector: input.collector,
    socSeries: snaps.flatMap((s, i) => (s.soc !== null && socIn(s.t) ? [{ t: s.t, soc: s.soc, charging: s.charging, ...(i > 0 && hidden(snaps[i - 1], s) ? { afterGap: true } : {}) }] : [])),
    period,
    periods,
    chartDays,
    breakdown,
  };
}
