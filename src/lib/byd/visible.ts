import type { Snapshot } from "@/lib/history/types";
import type { LiveEvent } from "@/lib/live/types";
import { isLocationReply } from "../live/location.ts";
import type { Json, VehicleOverview } from "./types";

/**
 * The BYD fields the cards of Agora read. Only the administrator gets the whole answers ("Todos os dados");
 * everybody else gets these. A card that reads a new field needs it here too (tests/raw-data.test.mjs checks).
 */
export const SHOWN = {
  vehicle: [
    "vin", "defaultCar", "autoAlias", "autoPlate", "autoBoughtTime", "brandName", "energyType", "modelName", "outModelType",
    "picMainUrl", "tboxVersion", "totalMileage",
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
  };
}

/** The same for an event: its text and changes, and the fields it merges into the page, without BYD's payload. */
export function visibleEvent(admin: boolean, ev: LiveEvent): LiveEvent {
  if (admin) return ev;
  const { raw: _raw, patch, ...event } = ev;
  void _raw;
  if (isLocationReply(ev)) event.location = true;
  if (!patch) return event;
  const { realtime: rt, charging: ch } = patch;
  return { ...event, patch: { ...(rt ? { realtime: pick(rt, SHOWN.realtime) } : {}), ...(ch ? { charging: charging(ch) } : {}) } };
}

/** The same for a stored reading: its values, without BYD's reply. */
export function visibleReading(admin: boolean, reading: Snapshot): Snapshot {
  if (admin) return reading;
  const { raw: _raw, ...rest } = reading;
  void _raw;
  return rest;
}
