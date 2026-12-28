import type { Said } from "@/lib/i18n/message";
import type { Json } from "@/lib/byd/types";

/** One reading of the car, stored as a line of JSON in data/users/<id>/history/<vin>.jsonl. */
export interface Snapshot {
  /** When the car took the reading (ms). */
  t: number;
  /** Where it came from: periodic poll, MQTT push, or a manual refresh. */
  src: "poll" | "mqtt" | "manual";
  soc: number | null;
  rangeKm: number | null;
  odoKm: number | null;
  speed: number | null;
  /** true while charging, false when not, null when unknown. */
  charging: boolean | null;
  chargePowerKw: number | null;
  lat?: number | null;
  lon?: number | null;
  /** When the car's GPS took the position (ms), from the GPS reply. */
  gpsT?: number | null;
  /** What BYD returned for this reading (realtime, charging, GPS). Kept on disk only. */
  raw?: { realtime?: Json; charging?: Json; gps?: Json };
  insideTemp?: number | null;
}

export interface ChargeSession {
  start: number;
  end: number;
  socStart: number;
  socEnd: number;
  kwh: number;
  maxPowerKw: number | null;
  avgPowerKw: number | null;
  /** "DC" above 22 kW, "AC" otherwise, null when power is unknown. */
  kind: "AC" | "DC" | null;
  lat: number | null;
  lon: number | null;
  /** The position comes from a reading before or after the charge, with the same odometer. */
  placeApprox: boolean;
  /** Start/end are bounded by sparse readings rather than seen directly. */
  approximate: boolean;
  /** Range the charge added (km): the car's own range at the end minus at the start. */
  kmAdded: number | null;
  /** true when the range was missing at one end and kmAdded comes from the battery % gained instead. */
  kmEstimated: boolean;
  /** What a price set on this charge is saved under. */
  key: string;
  /** Price per kWh used for `cost`: the charge's own when ownPrice, otherwise the one in Settings. */
  priceKwh: number | null;
  ownPrice: boolean;
  cost: number | null;
}

export interface Trip {
  start: number;
  end: number;
  km: number;
  socStart: number | null;
  socEnd: number | null;
  kwh: number | null;
  kwhPer100: number | null;
  avgSpeed: number | null;
  from: { lat: number; lon: number } | null;
  to: { lat: number; lon: number } | null;
  /** The position was taken from an earlier (from) or later (to) parked reading, with the same odometer. */
  /** Odometer where the trip ended: the key a trip's own price is saved under (survives re-estimated times). */
  endOdoKm: number | null;
  key: string | null;
  /** Price per kWh used for `cost`: the trip's own when ownPrice, otherwise the one in Settings. */
  priceKwh: number | null;
  ownPrice: boolean;
  /** Set when no reading covered the departure: the car left some time after this parked reading. */
  startAfter?: number;
  fromApprox?: boolean;
  toApprox?: boolean;
  /** GPS readings from departure to arrival, in order (may be empty). */
  path: { lat: number; lon: number; t: number }[];
  /** Too short for the 1 % SoC resolution to give a reliable consumption. */
  lowPrecision: boolean;
  /** Start time is estimated (sparse readings before departure). */
  approximate: boolean;
  cost: number | null;
}

export interface PeriodStats {
  key: string; // YYYY-MM-DD or YYYY-MM
  km: number;
  kwhUsed: number;
  kwhCharged: number;
  charges: number;
  trips: number;
  kwhPer100: number | null;
  cost: number | null;
}

/**
 * When the car is read by itself again. `at` is only known while it is "on"; a time already past is a reading being
 * made. "travel": Travel Mode is on. "paused": BYD refused the last login. "stopped": in the cloud, the cron job is not calling.
 */
export interface NextReading {
  state: "on" | "off" | "travel" | "paused" | "stopped";
  at: number | null;
}

export interface HistoryReport {
  vin: string;
  capacityKwh: number;
  capacitySource: "env" | "model" | "default";
  pricePerKwh: number | null;
  currency: string;
  since: number | null;
  snapshots: number;
  /** Average power into the battery in the last charge of the whole history, whatever the period; null when unknown. */
  lastChargeKw: number | null;
  charges: ChargeSession[];
  trips: Trip[];
  days: PeriodStats[];
  months: PeriodStats[];
  /** cost = sum of the trips' costs (energy used × each trip's price); costPer100 = that cost per 100 km of the trips that have one. */
  totals: {
    km: number;
    kwhUsed: number;
    kwhCharged: number;
    kwhPer100: number | null;
    cost: number | null;
    costPer100: number | null;
    charges: number;
    trips: number;
  };
  /** `mqtt` and `lastError` only reach the administrator (byd/visible.ts). */
  collector: { running: boolean; mqtt?: string; lastPoll: number | null; lastError?: Said | null; pollMinutes: number; next: NextReading };
  /** Sent to the administrator, whose pages also show the diagnostics. */
  admin?: true;
  /** SoC readings for the chart: the chosen period, or the last 14 days for "all". */
  socSeries: { t: number; soc: number; charging: boolean | null; afterGap?: boolean }[];
  /** The slice shown: trips, charges, totals, days and socSeries are limited to it. */
  period: { id: string; kind: "all" | "month" | "week"; from: string | null; to: string | null };
  /** Months (YYYY-MM) and weeks (Monday YYYY-MM-DD) that have trips or charges, newest first. */
  periods: { months: string[]; weeks: string[] };
  /** Day keys for the daily chart: the last 30 days for "all", otherwise every day of the period. */
  chartDays: string[];
  /** Per month ("all"), per week (a month) or per day (a week). */
  breakdown: { kind: "month" | "week" | "day"; rows: PeriodStats[] };
}
