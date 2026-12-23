import "server-only";
import { isDemoMode } from "@/lib/byd/config";
import { numSetting, setting } from "@/lib/settings/store";
import { listVehiclesOrSaved } from "@/lib/byd/service";
import {
  attachFixes,
  detectCharges,
  detectTrips,
  fixFromGps,
  guessCapacity,
  narrowDepartures,
  normalize,
  parkedCheckFrom,
  type GpsFix,
  type ParkedCheck,
} from "./analytics";
import { allEvents } from "@/lib/live/bus";
import { matchChargePrices, readPrices, tripKey } from "./trip-prices";
import { addDays, aggregateBy, dayKey, dayRange, inPeriod, parsePeriod, weekStart } from "./period";
import { collectorStatus } from "./collector";
import { demoSnapshots } from "./demo";
import { hiddenBy } from "./gaps";
import { readSnapshots } from "./store";
import { travelIntervals } from "./travel";
import type { UserId } from "@/lib/users/registry";
import type { HistoryReport } from "./types";

export async function buildReport(uid: UserId, vin: string, periodId?: string | null): Promise<HistoryReport> {
  const demo = isDemoMode(uid);
  // Stored history stays visible when the BYD cloud is unreachable.
  const vehicles = await listVehiclesOrSaved(uid).then((r) => r.vehicles).catch(() => []);
  const v = vehicles.find((x) => x.vin === vin) ?? {};
  const envCap = numSetting(uid, "BYD_BATTERY_KWH", 0);
  const modelCap = guessCapacity(`${v.outModelType ?? ""} ${v.modelName ?? ""}`);
  const capacityKwh = envCap > 0 ? envCap : (modelCap ?? 60);
  const capacitySource = envCap > 0 ? "env" : modelCap ? "model" : "default";
  const priceRaw = numSetting(uid, "BYD_PRICE_KWH", 0);
  const price = priceRaw > 0 ? priceRaw : demo ? 0.18 : null;
  const timeZone = setting(uid, "BYD_TIME_ZONE") || "Europe/Lisbon";

  // GPS replies BYD sent by MQTT are in the event log; readings that missed them get them back here.
  const events = demo ? [] : allEvents(uid, vin);
  const fixes: GpsFix[] = events
    .filter((e) => e.event === "remoteControl")
    .map((e) => fixFromGps(e.raw, e.at))
    .filter((f): f is GpsFix => f !== null);
  const snaps = normalize(demo ? demoSnapshots(capacityKwh) : attachFixes(readSnapshots(uid, vin), fixes));
  const hidden = hiddenBy(demo ? [] : travelIntervals(uid), vin);
  // Detection runs on every saved reading (a trip or charge can cross a period's edge); the period only filters the result.
  const detected = detectCharges(snaps, capacityKwh, price, hidden);
  // Same rule as the trips below. A charge's price and a trip's price don't touch each other.
  const chargePrices = readPrices("charge", uid, vin);
  const priceKeys = matchChargePrices(detected, chargePrices);
  const allCharges = detected.map((c) => {
    const key = priceKeys.get(c.start);
    if (key === undefined) return c;
    const p = chargePrices[key];
    return { ...c, key, priceKwh: p, ownPrice: true, cost: Math.round(c.kwh * p * 100) / 100 };
  });
  // Checks that saw the car parked but were not saved (nothing had changed) narrow when a trip can have started.
  const checks: ParkedCheck[] = events
    .filter((e) => e.event !== "remoteControl")
    .map((e) => parkedCheckFrom(e.raw, e.at))
    .filter((c): c is ParkedCheck => c !== null);
  // A price set on a trip wins over the one in Definições, which is only the fallback. 0 (free charging) is a price.
  const own = readPrices("trip", uid, vin);
  const allTrips = narrowDepartures(detectTrips(snaps, capacityKwh, price, hidden), snaps, checks).map((t) => {
    const key = tripKey(t.endOdoKm);
    const mine = key !== null && key in own ? own[key] : null;
    const p = mine ?? price;
    const cost = p === null || t.kwh === null ? null : Math.round(t.kwh * p * 100) / 100;
    return { ...t, key, priceKwh: p, ownPrice: mine !== null, cost };
  });
  const day = (t: number) => dayKey(t, timeZone);
  const period = parsePeriod(periodId);
  const charges = allCharges.filter((c) => inPeriod(day(c.start), period));
  const trips = allTrips.filter((t) => inPeriod(day(t.start), period));

  const starts = [...allTrips.map((t) => t.start), ...allCharges.map((c) => c.start)].map(day);
  const periods = {
    months: [...new Set(starts.map((k) => k.slice(0, 7)))].sort().reverse(),
    weeks: [...new Set(starts.map(weekStart))].sort().reverse(),
  };
  const today = day(Date.now());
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
    demo,
    capacityKwh,
    capacitySource,
    pricePerKwh: price,
    currency: setting(uid, "BYD_CURRENCY") || "EUR",
    since: snaps[0]?.t ?? null,
    snapshots: snaps.length,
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
    collector: demo ? { running: false, mqtt: "off", lastPoll: null, lastError: null, pollMinutes: 0, next: { state: "off", at: null } } : collectorStatus(uid),
    socSeries: snaps.flatMap((s, i) => (s.soc !== null && socIn(s.t) ? [{ t: s.t, soc: s.soc, charging: s.charging, ...(i > 0 && hidden(snaps[i - 1], s) ? { afterGap: true } : {}) }] : [])),
    period,
    periods,
    chartDays,
    breakdown,
  };
}
