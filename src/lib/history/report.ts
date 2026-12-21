import "server-only";
import { isDemoMode } from "@/lib/byd/config";
import { numSetting, setting } from "@/lib/settings/store";
import { listVehiclesOrSaved } from "@/lib/byd/service";
import { aggregate, detectCharges, detectTrips, guessCapacity, normalize } from "./analytics";
import { collectorStatus } from "./collector";
import { demoSnapshots } from "./demo";
import { readSnapshots } from "./store";
import type { HistoryReport } from "./types";

export async function buildReport(vin: string): Promise<HistoryReport> {
  const demo = isDemoMode();
  // Stored history stays visible when the BYD cloud is unreachable.
  const vehicles = await listVehiclesOrSaved().then((r) => r.vehicles).catch(() => []);
  const v = vehicles.find((x) => x.vin === vin) ?? {};
  const envCap = numSetting("BYD_BATTERY_KWH", 0);
  const modelCap = guessCapacity(`${v.outModelType ?? ""} ${v.modelName ?? ""}`);
  const capacityKwh = envCap > 0 ? envCap : (modelCap ?? 60);
  const capacitySource = envCap > 0 ? "env" : modelCap ? "model" : "default";
  const priceRaw = numSetting("BYD_PRICE_KWH", 0);
  const price = priceRaw > 0 ? priceRaw : demo ? 0.18 : null;
  const timeZone = setting("BYD_TIME_ZONE") || "Europe/Lisbon";

  const snaps = normalize(demo ? demoSnapshots(capacityKwh) : readSnapshots(vin));
  const charges = detectCharges(snaps, capacityKwh, price);
  const trips = detectTrips(snaps, capacityKwh, price);
  const days = aggregate(trips, charges, timeZone, price, 10);
  const months = aggregate(trips, charges, timeZone, price, 7);
  const km = trips.reduce((s, t) => s + t.km, 0);
  const kwhUsed = trips.reduce((s, t) => s + (t.kwh ?? 0), 0);
  const kwhCharged = charges.reduce((s, c) => s + c.kwh, 0);
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const since = Date.now() - 14 * 86400_000;

  return {
    vin,
    demo,
    capacityKwh,
    capacitySource,
    pricePerKwh: price,
    currency: setting("BYD_CURRENCY") || "EUR",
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
      cost: price === null ? null : Math.round(kwhCharged * price * 100) / 100,
      charges: charges.length,
      trips: trips.length,
    },
    collector: demo ? { running: false, mqtt: "off", lastPoll: null, lastError: null, pollMinutes: 0 } : collectorStatus(),
    socSeries: snaps.filter((s) => s.t >= since && s.soc !== null).map((s) => ({ t: s.t, soc: s.soc as number })),
  };
}
