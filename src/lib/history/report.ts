import "server-only";
import { numSetting, setting } from "@/lib/settings/store";
import { listVehiclesOrSaved } from "@/lib/byd/service";
import { fixFromGps, guessCapacity, parkedCheckFrom, type GpsFix, type ParkedCheck } from "./analytics";
import { allEvents } from "@/lib/live/bus";
import { readPrices } from "./trip-prices";
import { collectorStatus } from "./collector";
import { hiddenBy } from "./gaps";
import { makeReport } from "./make-report";
import { readSnapshots } from "./store";
import { travelIntervals } from "./travel";
import type { UserId } from "@/lib/users/registry";
import type { HistoryReport } from "./types";

/** Brings together what is stored about a car; make-report.ts does the sums. */
export async function buildReport(uid: UserId, vin: string, periodId?: string | null): Promise<HistoryReport> {
  // Stored history stays visible when the BYD cloud is unreachable.
  const vehicles = await listVehiclesOrSaved(uid).then((r) => r.vehicles).catch(() => []);
  const v = vehicles.find((x) => x.vin === vin) ?? {};
  const envCap = numSetting(uid, "BYD_BATTERY_KWH", 0);
  const modelCap = guessCapacity(`${v.outModelType ?? ""} ${v.modelName ?? ""}`);
  const capacityKwh = envCap > 0 ? envCap : (modelCap ?? 60);
  const capacitySource = envCap > 0 ? "env" : modelCap ? "model" : "default";
  const price = numSetting(uid, "BYD_PRICE_KWH", 0);

  // GPS replies BYD sent by MQTT are in the event log; readings that missed them get them back here.
  const events = allEvents(uid, vin);
  const fixes: GpsFix[] = events
    .filter((e) => e.event === "remoteControl")
    .map((e) => fixFromGps(e.raw, e.at))
    .filter((f): f is GpsFix => f !== null);
  // Checks that saw the car parked but were not saved (nothing had changed) narrow when a trip can have started.
  const checks: ParkedCheck[] = events
    .filter((e) => e.event !== "remoteControl")
    .map((e) => parkedCheckFrom(e.raw, e.at))
    .filter((c): c is ParkedCheck => c !== null);

  return makeReport({
    vin,
    periodId,
    readings: readSnapshots(uid, vin),
    fixes,
    checks,
    hidden: hiddenBy(travelIntervals(uid), vin),
    capacityKwh,
    capacitySource,
    price: price > 0 ? price : null,
    tripPrices: readPrices("trip", uid, vin),
    chargePrices: readPrices("charge", uid, vin),
    currency: setting(uid, "BYD_CURRENCY") || "EUR",
    timeZone: setting(uid, "BYD_TIME_ZONE") || "Europe/Lisbon",
    collector: collectorStatus(uid),
    now: Date.now(),
  });
}
