import "server-only";
import { existsSync, readFileSync } from "node:fs";
import { chargeCode, num } from "@/lib/format";
import { appendPrivate } from "@/lib/security/files";
import { noteSeen } from "./travel";
import { prepareUserDir, userFile, userState, type UserId } from "@/lib/users/registry";
import type { Json } from "@/lib/byd/types";
import type { Snapshot } from "./types";

/** Readings are kept per person, also when two people share a car. */
export function historyFile(uid: UserId, vin: string): string {
  return userFile(uid, "history", `${vin.replace(/[^A-Za-z0-9]/g, "")}.jsonl`);
}

export function readSnapshots(uid: UserId, vin: string): Snapshot[] {
  const memory = userState(uid, "history", () => new Map<string, Snapshot[]>());
  const hit = memory.get(vin);
  if (hit) return hit;
  const file = historyFile(uid, vin);
  const list: Snapshot[] = [];
  if (existsSync(/*turbopackIgnore: true*/ file)) {
    for (const line of readFileSync(/*turbopackIgnore: true*/ file, "utf8").split("\n")) {
      if (!line.trim()) continue;
      try {
        const { raw: _raw, ...snap } = JSON.parse(line) as Snapshot;
        void _raw; // BYD's raw replies stay on disk; see readingsBetween()
        list.push(snap);
      } catch {
        // skip a torn line
      }
    }
  }
  memory.set(vin, list);
  return list;
}

/** Fields that matter for charges/trips; a reading equal on all of them is not stored. */
function sameState(a: Snapshot, b: Snapshot): boolean {
  return a.soc === b.soc && a.odoKm === b.odoKm && a.charging === b.charging && (a.speed ?? 0) === (b.speed ?? 0);
}

const KEEPALIVE_MS = 60 * 60_000;

export function appendSnapshot(uid: UserId, vin: string, snap: Snapshot): boolean {
  if (!snap.t || (snap.soc === null && snap.odoKm === null)) return false;
  noteSeen(uid, vin, snap.soc, snap.odoKm);
  const list = readSnapshots(uid, vin);
  const last = list[list.length - 1];
  if (last) {
    if (snap.t <= last.t) return false; // same or older car reading
    if (sameState(last, snap) && snap.t - last.t < KEEPALIVE_MS && snap.lat == null) return false;
  }
  prepareUserDir(uid, "history");
  appendPrivate(historyFile(uid, vin), JSON.stringify(snap));
  const { raw: _raw, ...light } = snap;
  void _raw;
  list.push(light);
  return true;
}

/** Readings between two times, read from disk with BYD's raw replies. */
export function readingsBetween(uid: UserId, vin: string, from: number, to: number): Snapshot[] {
  const file = historyFile(uid, vin);
  if (!existsSync(/*turbopackIgnore: true*/ file)) return [];
  const out: Snapshot[] = [];
  for (const line of readFileSync(/*turbopackIgnore: true*/ file, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try {
      const s = JSON.parse(line) as Snapshot;
      if (s.t >= from && s.t <= to) out.push(s);
    } catch {
      // skip a torn line
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

export function lastSnapshot(uid: UserId, vin: string): Snapshot | null {
  const list = readSnapshots(uid, vin);
  return list[list.length - 1] ?? null;
}

/** A timestamp from the car (seconds or ms) in ms, or null. */
function carTime(v: unknown): number | null {
  const n = num(v);
  return n && n > 0 ? (n < 1e12 ? n * 1000 : n) : null;
}

/** Build a snapshot from a realtime payload (HTTP or MQTT vehicleInfo) and optional charging/GPS data. */
export function snapshotFrom(rt: Json | null, src: Snapshot["src"], extra: { charging?: Json | null; gps?: Json | null } = {}): Snapshot | null {
  if (!rt) return null;
  if (num(rt.onlineState) === 0 && !num(rt.elecPercent)) return null; // asleep placeholder
  if (num(rt.elecPercent) === 0 && !num(rt.totalMileage) && !num(rt.enduranceMileage)) return null; // reply with every field at 0
  // The car's own timestamp for this reading, not when the dashboard received it.
  const t = carTime(rt.time) ?? Date.now();
  const soc = num(rt.elecPercent, { negativeIsNull: true }) ?? num(extra.charging?.soc, { negativeIsNull: true });
  const odo = num(rt.totalMileage);
  const state = chargeCode(rt, extra.charging);
  const charging = state === null ? null : state === 1;
  const lat = num(extra.gps?.latitude);
  const lon = num(extra.gps?.longitude);
  const validGps = lat !== null && lon !== null && !(lat === 0 && lon === 0);
  const power = num(extra.charging?.chargePower ?? rt.chargePower);
  const rate = num(rt.rate);
  return {
    t,
    src,
    soc: soc === 0 && odo === null ? null : soc,
    rangeKm: num(rt.enduranceMileage, { negativeIsNull: true }),
    odoKm: odo && odo > 0 ? odo : null,
    speed: num(rt.speed, { negativeIsNull: true }),
    charging,
    chargePowerKw: charging ? (power ?? (rate !== null && rate > -999 ? Math.abs(rate) : null)) : null,
    lat: validGps ? lat : null,
    lon: validGps ? lon : null,
    gpsT: validGps ? carTime(extra.gps?.gpsTimeStamp) : null,
    raw: {
      realtime: rt,
      ...(extra.charging ? { charging: extra.charging } : {}),
      ...(extra.gps ? { gps: extra.gps } : {}),
    },
    insideTemp: num(rt.tempInCar),
  };
}
