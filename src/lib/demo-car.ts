import type { Json, VehicleOverview } from "./byd/types";
import { visibleOverview, visibleVehicles } from "./byd/visible.ts";
import { guessCapacity } from "./history/analytics.ts";
import { makeReport } from "./history/make-report.ts";
import { addDays, dayKey } from "./history/period.ts";
import type { Prices } from "./history/price-keys";
import type { HistoryReport, Snapshot } from "./history/types";
import { pair, type Lang } from "./i18n/lang.ts";
import { SETTINGS, type SettingView } from "./settings/schema.ts";

/**
 * The made-up car of the demonstration (demo-mode.ts): about three months of readings up to now, with BYD's own field
 * names. They go through the same calculations as anybody's, so the pages show what they would for a real car.
 * Nothing here is read from or written to anywhere. The public page has a smaller car of its own, in demo.ts.
 */

const MIN = 60_000;
const TIME_ZONE = "Europe/Lisbon";
const DAYS = 90;
const MODEL = "BYD DOLPHIN";
const CAPACITY = guessCapacity(MODEL)!;
const PRICE = 0.16;
const HOME_KW = 7.2;
const FAST_KW = 62;
const KM_PER_PERCENT = 4.15;
const FIRST_ODOMETER = 14_210;
/** The charge going on when the demonstration opens began this long before. */
const CHARGING_FOR = 40 * MIN;
const EVERY = 5 * MIN;

export const DEMO_VIN = "DEMO0000000000000";

type Place = [lat: number, lon: number];
/** Public places around Lisbon and the main roads between them. The first is where the car usually sleeps. */
const START: Place = [38.7679, -9.0989];
const ROUTES: Record<"office" | "beach" | "hills" | "far", { via: Place[]; speed: number }> = {
  office: { via: [[38.7752, -9.1187], [38.7689, -9.1385], [38.7597, -9.1601], [38.7535, -9.1868], [38.7433, -9.2146], [38.7469, -9.2521], [38.7398, -9.2824], [38.7371, -9.3023]], speed: 48 },
  beach: { via: [[38.7601, -9.1599], [38.7322, -9.1705], [38.7195, -9.2196], [38.7137, -9.2812], [38.7069, -9.3364], [38.7143, -9.3926], [38.6979, -9.4215]], speed: 55 },
  hills: { via: [[38.7689, -9.1385], [38.7535, -9.1868], [38.7469, -9.2521], [38.7649, -9.2991], [38.7864, -9.3421], [38.7989, -9.3872]], speed: 50 },
  far: { via: [[38.7868, -9.0935], [38.7588, -9.0398], [38.7241, -8.9668], [38.6393, -8.9143], [38.6111, -8.7013], [38.6466, -8.4532], [38.6455, -8.2141], [38.5983, -8.0349], [38.5662, -7.9098]], speed: 96 },
};
type Destination = keyof typeof ROUTES;

const round = (n: number, digits = 1) => Math.round(n * 10 ** digits) / 10 ** digits;

function distance([lat1, lon1]: Place, [lat2, lon2]: Place): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 12_742 * Math.asin(Math.sqrt(h));
}

/** The point after `part` (0 to 1) of the way. */
function along(points: Place[], part: number): Place {
  const legs = points.slice(1).map((p, i) => distance(points[i], p));
  let left = part * legs.reduce((a, b) => a + b, 0);
  for (let i = 0; i < legs.length; i++) {
    if (left <= legs[i]) return [0, 1].map((k) => round(points[i][k] + ((points[i + 1][k] - points[i][k]) * left) / legs[i], 5)) as Place;
    left -= legs[i];
  }
  return points[points.length - 1];
}

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit" });
/** An hour of the day in Lisbon, in summer and winter time. */
function lisbon(day: string, hour: number, minute: number): number {
  const utc = Date.parse(`${day}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00Z`);
  const [h, m] = clock.format(utc).split(":").map(Number);
  const ahead = (h * 60 + m - hour * 60 - minute + 1440) % 1440;
  return utc - ahead * MIN;
}

interface Car {
  readings: Snapshot[];
  chargePrices: Prices;
  /** The last reading made by itself, and when the next one is. */
  readAt: number;
  nextAt: number;
}

/** Everything the car did until `now`, in a demonstration that started at `start`. */
function drive(start: number, now: number): Car {
  const readings: Snapshot[] = [];
  const chargePrices: Prices = {};
  let soc = 78;
  let odo = FIRST_ODOMETER;
  let place: Place = START;
  let away: Destination | null = null;
  const chargeFrom = start - CHARGING_FOR;
  /** The car is parked before that charge. */
  const free = chargeFrom - 15 * MIN;

  const read = (t: number, more: Partial<Snapshot> = {}) => {
    const level = Math.round(soc);
    readings.push({ t, src: "poll", soc: level, rangeKm: Math.round(level * KM_PER_PERCENT), odoKm: Math.round(odo), speed: 0, charging: false, chargePowerKw: null, lat: place[0], lon: place[1], gpsT: t, insideTemp: 20, ...more });
  };
  /** Out, or back when it is there already. Does nothing when there isn't time for it. */
  const go = (to: Destination, at: number, per100: number) => {
    const { via, speed } = ROUTES[to];
    const points = away ? [START, ...via].reverse() : [START, ...via];
    const km = points.slice(1).reduce((sum, p, i) => sum + distance(points[i], p), 0) * 1.08;
    const end = at + Math.round((km / speed) * 60) * MIN;
    if (end > free) return;
    const [socBefore, odoBefore] = [soc, odo];
    read(at);
    for (let t = at + EVERY; ; t += EVERY) {
      const part = Math.min(1, (t - at) / (end - at));
      soc = socBefore - (part * km * per100) / CAPACITY;
      odo = odoBefore + part * km;
      place = along(points, part);
      read(Math.min(t, end), part < 1 ? { speed: Math.round(speed * (0.75 + ((t / EVERY) % 4) * 0.15)) } : {});
      if (part === 1) break;
    }
    read(end + EVERY);
    away = away ? null : to;
  };
  /** Up to this level. Does nothing when it would not end before `until`. */
  const charge = (at: number, level: number, kw: number, until: number, price?: number) => {
    const hours = (((level - soc) / 100) * CAPACITY) / kw;
    if (hours <= 0 || (until < Infinity && at + hours * 3_600_000 > until)) return;
    if (price !== undefined) chargePrices[`at:${at}`] = price;
    const from = soc;
    for (let t = at; ; t += EVERY) {
      if (t > now) return;
      soc = Math.min(level, from + (((t - at) / 3_600_000) * kw * 100) / CAPACITY);
      const done = soc >= level;
      read(t, done ? {} : { charging: true, chargePowerKw: kw });
      if (!done) continue;
      if (t + EVERY <= now) read(t + EVERY);
      return;
    }
  };

  const today = dayKey(start, TIME_ZONE);
  for (let ago = DAYS; ago >= 0; ago--) {
    const day = addDays(today, -ago);
    const n = Date.parse(day) / 86_400_000;
    const weekday = new Date(day).getUTCDay();
    // Different every day, but the same in every visit.
    const vary = (n * 7) % 5;
    const at = (hour: number, minute: number) => lisbon(day, hour, minute + vary * 3);
    const per100 = 12.9 + vary * 0.6;
    const longDrive = (d: number) => ((d - 2) / 7) % 4 === 0; // one Saturday in four
    if (weekday === 6 && longDrive(n) && ago > 3) {
      go("far", at(9, 20), 15.6);
      charge(at(12, 30), 90, FAST_KW, free, 0.42);
      if (away) go("far", at(17, 45), 15.9);
    } else if (weekday === 6) {
      go("beach", at(10, 30), per100);
      if (away) go("beach", at(17, 10), per100 + 0.8);
    } else if (weekday === 0) {
      if (vary > 1) go("hills", at(11, 0), per100 + 0.6);
      if (away) go("hills", at(16, 30), per100 - 0.9);
    } else {
      go("office", at(8, 5), per100);
      // Once in a while the office's charger is free.
      if (away && n % 11 === 0 && ago > 3) charge(at(9, 30), Math.min(90, soc + 25), HOME_KW, free, 0);
      if (away) go("office", at(18, 5), per100 + 1.1);
    }
    if (away || ago === 0) continue;
    // Little in the last days, so that the charge going on now has some way to go.
    if (weekday === 5 && longDrive(n + 1) && ago > 4) charge(at(21, 0), 100, HOME_KW, free);
    else if (soc < 45) charge(at(21, 30), ago > 3 ? 85 : 62, HOME_KW, free);
  }

  const readAt = start + Math.floor((now - start) / EVERY) * EVERY;
  charge(chargeFrom, 100, HOME_KW, Infinity);
  return { readings, chargePrices, readAt, nextAt: readAt + EVERY };
}

const vehicle = (odometer: number): Json => ({
  vin: DEMO_VIN,
  defaultCar: 1,
  autoAlias: "Dolphin",
  autoPlate: "DEMO",
  autoBoughtTime: Date.parse("2025-09-12T10:00:00Z"),
  brandName: "BYD",
  energyType: "0",
  modelName: "DOLPHIN",
  outModelType: MODEL,
  totalMileage: odometer,
});

const lastOf = (car: Car) => car.readings[car.readings.length - 1];

export function demoVehicles(start: number, now: number): Json[] {
  return visibleVehicles(false, [vehicle(lastOf(drive(start, now)).odoKm!)]);
}

/** What Home gets. `fresh`: Refresh was pressed, so the reading is of this moment and not the last one made by itself. */
export function demoOverview(start: number, now: number, lang: Lang, fresh: boolean): VehicleOverview {
  const { readings, readAt: automatic } = drive(start, now);
  const readAt = fresh ? now : automatic;
  const last = readings[readings.length - 1];
  const charging = last.charging === true;
  const left = Math.round((((100 - last.soc!) / 100) * CAPACITY * 60) / HOME_KW);
  const seconds = Math.floor(readAt / 1000);
  const corners = ["leftFront", "rightFront", "leftRear", "rightRear"];
  const service = (daysAgo: number, km: number, name: string) => ({
    ro_no: `DEMO-${km}`,
    last_balance_date: addDays(dayKey(start, TIME_ZONE), -daysAgo),
    total_mileage: km,
    repair_type_code: name,
    shop_name: pair("Example workshop", "Oficina de exemplo")[lang],
  });
  const message = (id: number, at: number, title: string, content: string) => ({ pushId: id, pushTime: at, title, content });
  const chargeState = { chargingState: charging ? 1 : 0, ...(charging ? { chargePower: HOME_KW, chargePowerUnit: "kW" } : {}) };
  return visibleOverview(false, {
    vin: DEMO_VIN,
    vehicle: vehicle(last.odoKm!),
    realtime: {
      time: seconds,
      speed: 0,
      elecPercent: last.soc,
      enduranceMileage: last.rangeKm,
      totalMileage: last.odoKm,
      totalEnergy: "14.3",
      recent50kmEnergy: "13.6",
      ...chargeState,
      connectState: 1,
      ...(charging ? { gl: HOME_KW * 1000, remainingHours: Math.floor(left / 60), remainingMinutes: left % 60 } : {}),
      ...Object.fromEntries(corners.flatMap((k) => [[`${k}Door`, 0], [`${k}DoorLock`, 2], [`${k}Window`, 1], [`${k}Tirepressure`, k === "rightRear" ? 2.4 : 2.5]])),
      backCover: 0,
      forehold: 0,
      tirePressUnit: 1,
      tirepressureSystem: 0,
      tempInCar: 20,
      mainSettingTempNew: 21,
      airRunState: 2,
      stearingWheelHeatState: 1,
      mainSeatHeatState: 1,
      mainSeatVentilationState: 1,
      copilotSeatHeatState: 1,
      copilotSeatVentilationState: 1,
      powerSystem: 0,
      abs: 0,
      esp: 0,
      eps: 0,
      srs: 0,
      svs: 0,
      ect: 0,
      epb: 1,
    },
    gps: { latitude: last.lat, longitude: last.lon, gpsTimeStamp: seconds },
    energy: {
      cumulativeEnergyConsumption: { avgEvConsumption: "14.3", evUnit: "kWh/100km" },
      nearestEnergyConsumption: { avgEvConsumption: "13.6", evConsumption: "6.8", evUnit: "kWh/100km", evValueUnit: "kWh", driveDistribution: "84", airDistribution: "10", electDistribution: "4", otherDistribution: "2" },
    },
    charging: { ...chargeState, soc: last.soc, waitStatus: 0, updateTime: seconds },
    maintenance: [service(48, 15_020, pair("15,000 km service", "Revisão dos 15 000 km")[lang])],
    notifications: [
      message(2, start - CHARGING_FOR, pair("Charging started", "Início do carregamento")[lang], pair("Your car started charging.", "O teu carro começou a carregar.")[lang]),
      message(1, start - 27 * 3_600_000, pair("Charging finished", "Carregamento concluído")[lang], pair("Your car finished charging.", "O teu carro terminou de carregar.")[lang]),
    ],
    errors: {},
    fetchedAt: readAt,
    readAt,
  });
}

const collector = (car: Car): HistoryReport["collector"] => ({ running: true, lastPoll: car.readAt, pollMinutes: 30, next: { state: "on", at: car.nextAt } });

export function demoReport(start: number, now: number, periodId: string | null): HistoryReport {
  const car = drive(start, now);
  return makeReport({
    vin: DEMO_VIN,
    periodId,
    readings: car.readings,
    capacityKwh: CAPACITY,
    capacitySource: "model",
    price: PRICE,
    tripPrices: {},
    chargePrices: car.chargePrices,
    currency: "EUR",
    timeZone: TIME_ZONE,
    collector: collector(car),
    now,
  });
}

/** What the Settings page gets: the values of an account from Portugal, without the administrator's settings. */
export function demoSettings(): { role: "member"; cloud: boolean; settings: SettingView[] } {
  const set: Record<string, string> = { BYD_USERNAME: "demo@example.com", BYD_REGION: "eu", BYD_COUNTRY_CODE: "PT", BYD_PRICE_KWH: String(PRICE) };
  const settings = SETTINGS.filter((s) => !s.admin && s.kind !== "secret").map((s): SettingView => ({ key: s.key, value: set[s.key] ?? s.fallback, source: s.key in set ? "page" : "default" }));
  return { role: "member", cloud: true, settings };
}
