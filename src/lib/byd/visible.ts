import type { HistoryReport } from "@/lib/history/types";
import type { LiveEvent } from "@/lib/live/types";
import { isLocationReply } from "../live/location.ts";
import { plainError } from "./plain-error.ts";
import type { Json, VehicleOverview } from "./types";

/**
 * The BYD fields the cards of Agora read. Only the administrator gets the whole answers ("Todos os dados");
 * everybody else gets these. A card that reads a new field needs it here too (tests/raw-data.test.mjs checks).
 */
export const SHOWN = {
  vehicle: [
    "vin", "defaultCar", "autoAlias", "autoPlate", "autoBoughtTime", "brandName", "energyType", "modelName", "outModelType",
    "picMainUrl", "totalMileage",
  ],
  realtime: [
    "time", "speed", "elecPercent", "powerBattery", "enduranceMileage", "evEndurance", "oilPercent", "totalMileage",
    "totalEnergy", "recent50kmEnergy", "nearestEnergyConsumption",
    "chargingState", "chargeState", "connectState", "waitStatus", "chargePower", "chargePowerUnit", "rate", "gl", "evSocLimit",
    "remainingHours", "remainingMinutes", "fullHour", "fullMinute",
    "bookingChargeState", "bookingChargingHour", "bookingChargingMinute", "chargeStartTimeHour", "chargeStartTimeMin",
    "leftFrontDoor", "rightFrontDoor", "leftRearDoor", "rightRearDoor", "backCover", "trunkLid", "forehold",
    "leftFrontDoorLock", "rightFrontDoorLock", "leftRearDoorLock", "rightRearDoorLock",
    "leftFrontWindow", "rightFrontWindow", "leftRearWindow", "rightRearWindow", "skylight", "sentryStatus",
    "leftFrontTirepressure", "rightFrontTirepressure", "leftRearTirepressure", "rightRearTirepressure", "tirePressUnit",
    "leftFrontTireStatus", "rightFrontTireStatus", "leftRearTireStatus", "rightRearTireStatus", "tirepressureSystem", "rapidTireLeak",
    "tempInCar", "mainSettingTempNew", "airRunState", "stearingWheelHeatState", "steeringWheelHeatState",
    "mainSeatHeatState", "mainSeatVentilationState", "copilotSeatHeatState", "copilotSeatVentilationState",
    "lrSeatHeatState", "lrSeatVentilationState", "rrSeatHeatState", "rrSeatVentilationState",
    "powerSystem", "abs", "esp", "eps", "srs", "svs", "ect", "epb", "batteryHeatState", "upgradeStatus",
  ],
  gps: ["latitude", "longitude", "gpsTimeStamp", "time"],
  cumulative: ["avgEvConsumption", "avgOilConsumption", "evUnit", "oilUnit"],
  nearest: ["avgEvConsumption", "evConsumption", "evUnit", "evValueUnit", "driveDistribution", "airDistribution", "electDistribution", "otherDistribution"],
  charging: [
    "soc", "chargingState", "waitStatus", "chargePower", "chargePowerUnit", "fullHour", "fullMinute", "evSocLimit", "updateTime", "time",
  ],
  maintenance: ["ro_no", "last_balance_date", "total_mileage", "repair_type_code", "shop_name"],
  notifications: ["pushId", "messageId", "pushTime", "title", "messageTitle", "content", "messageContent"],
} as const;

/** Fields a card reads only for the administrator: they say nothing about the car to anybody else. */
export const ADMIN_FIELDS = ["tboxVersion"];

/** Events about the car and the person's own settings. The rest (MQTT connection, messages that can't be read) are diagnostics. */
const EVENTS = new Set(["auto", "vehicleInfo", "vehicleStatusPush", "smartCharge", "remoteControl", "poll", "refresh", "history", "poll-error", "settings"]);

/** Changes that have a name in the pages (FIELDS in live.tsx and live/pairs.ts). The others are listed by their BYD code. */
export const NAMED = new Set([
  "leftFrontDoorLock", "rightFrontDoorLock", "leftRearDoorLock", "rightRearDoorLock",
  "leftFrontDoor", "rightFrontDoor", "leftRearDoor", "rightRearDoor", "backCover", "trunkLid", "forehold",
  "leftFrontWindow", "rightFrontWindow", "leftRearWindow", "rightRearWindow", "skylight",
  "elecPercent", "powerBattery", "soc", "enduranceMileage", "evEndurance", "oilEndurance", "totalMileage", "speed",
  "tempInCar", "mainSettingTempNew", "airRunState", "chargingState", "chargeState", "chargePower", "onlineState", "powerGear", "sentryStatus",
  "mainSeatHeatState", "mainSeatVentilationState", "copilotSeatHeatState", "copilotSeatVentilationState",
  "leftFrontTirepressure", "rightFrontTirepressure", "leftRearTirepressure", "rightRearTirepressure", "tirepressureSystem", "epb",
  "fullHour", "fullMinute", "remainingHours", "remainingMinutes",
  "bookingChargingHour", "bookingChargingMinute", "chargeStartTimeHour", "chargeStartTimeMin",
]);

const isObject = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);

function pick(from: Json, keys: readonly string[]): Json {
  return Object.fromEntries(keys.filter((k) => k in from).map((k) => [k, from[k]]));
}
const some = (from: Json | null, keys: readonly string[]) => (from ? pick(from, keys) : null);
const each = (list: Json[] | null, keys: readonly string[]) => list?.map((x) => pick(x, keys)) ?? null;

/** The charge limit can come inside any group of the charging answer (see chargeLimit). */
function charging(from: Json): Json {
  const groups = Object.entries(from).filter(([, v]) => isObject(v) && "evSocLimit" in v);
  return { ...Object.fromEntries(groups.map(([k, v]) => [k, pick(v as Json, ["evSocLimit"])])), ...pick(from, SHOWN.charging) };
}

export const visibleVehicles = (admin: boolean, vehicles: Json[]): Json[] => (admin ? vehicles : vehicles.map((v) => pick(v, SHOWN.vehicle)));

/** What a person's browser receives of a reading of their own car. */
export function visibleOverview<T extends VehicleOverview>(admin: boolean, data: T): T {
  if (admin) return { ...data, allData: true };
  const { cumulativeEnergyConsumption: total, nearestEnergyConsumption: near } = data.energy ?? {};
  return {
    ...data,
    vehicle: pick(data.vehicle, SHOWN.vehicle),
    realtime: some(data.realtime, SHOWN.realtime),
    gps: some(data.gps, SHOWN.gps),
    energy: data.energy && {
      ...(isObject(total) ? { cumulativeEnergyConsumption: pick(total, SHOWN.cumulative) } : {}),
      ...(isObject(near) ? { nearestEnergyConsumption: pick(near, SHOWN.nearest) } : {}),
    },
    charging: data.charging && charging(data.charging),
    maintenance: each(data.maintenance, SHOWN.maintenance),
    notifications: each(data.notifications, SHOWN.notifications),
    errors: Object.fromEntries(Object.entries(data.errors).map(([k, v]) => [k, plainError(v)])),
  };
}

/**
 * The same for an event: its text and changes, and the fields it merges into the page, without BYD's payload nor
 * codes. null when it is only a diagnostic.
 */
export function visibleEvent(admin: boolean, ev: LiveEvent): LiveEvent | null {
  if (admin) return ev;
  const known = EVENTS.has(ev.event);
  if (!known && !ev.patch && !ev.changes.length) return null;
  const { raw: _raw, patch, ...event } = ev;
  void _raw;
  // A push BYD has not sent before: what it changed counts, its name is a code.
  if (!known) event.event = "vehicleInfo";
  event.changes = ev.changes.filter((c) => NAMED.has(c.key));
  if (ev.summary && ev.level !== "info") event.summary = plainError(ev.summary);
  if (isLocationReply(ev)) event.location = true;
  if (!patch) return event;
  const { realtime: rt, charging: ch } = patch;
  return { ...event, patch: { ...(rt ? { realtime: pick(rt, SHOWN.realtime) } : {}), ...(ch ? { charging: charging(ch) } : {}) } };
}

/** The state of the background readings: whether they run and when, without the connection and its errors. */
export function visibleCollector(admin: boolean, c: HistoryReport["collector"]): HistoryReport["collector"] {
  return admin ? c : { running: c.running, lastPoll: c.lastPoll, pollMinutes: c.pollMinutes, next: c.next };
}
