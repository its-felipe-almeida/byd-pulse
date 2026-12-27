import type { Hidden } from "./gaps";
import type { ChargeSession, PeriodStats, Snapshot, Trip } from "./types";

/** Usable battery capacity (kWh) of BYD models, used to turn SoC % into kWh. */
const CAPACITY_BY_MODEL: [RegExp, number][] = [
  [/dolphin\s*surf|seagull/i, 43.2],
  [/dolphin\s*mini/i, 38],
  [/dolphin/i, 60.5],
  [/atto\s*2/i, 45.1],
  [/atto\s*3|yuan\s*plus/i, 60.5],
  [/seal\s*u|song\s*plus/i, 71.8],
  [/sealion\s*7/i, 82.5],
  [/seal/i, 82.5],
  [/han/i, 85.4],
  [/tang/i, 108.8],
  [/enyaq|e6/i, 71.7],
];

export function guessCapacity(modelName: string): number | null {
  for (const [re, kwh] of CAPACITY_BY_MODEL) if (re.test(modelName)) return kwh;
  return null;
}

const MIN = 60_000;
/** A gap this long with no odometer change ends a trip. */
const TRIP_BREAK_MS = 15 * MIN;
/** Readings closer than this to each other are merged. */
const DEDUPE_MS = 30_000;
/** Poll interval used while the car is active. */
const ACTIVE_GAP_MS = 5 * MIN;

/**
 * BYD sometimes answers with every field at 0 (battery, range and odometer) and then the real values again. A battery
 * that is really at 0 % comes with the odometer. Older versions saved those replies: they stay in the file, unused.
 */
export function isEmptyReading(s: Pick<Snapshot, "soc" | "rangeKm" | "odoKm">): boolean {
  return s.soc === 0 && !s.rangeKm && !s.odoKm;
}

export function normalize(snapshots: Snapshot[]): Snapshot[] {
  const sorted = [...snapshots].filter((s) => s.t > 0 && !isEmptyReading(s)).sort((a, b) => a.t - b.t);
  const out: Snapshot[] = [];
  for (const s of sorted) {
    const prev = out[out.length - 1];
    if (prev && s.t - prev.t < DEDUPE_MS) {
      // Merge: keep the newest non-null values.
      out[out.length - 1] = mergeSnap(prev, s);
    } else out.push({ ...s });
  }
  // Odometer never goes backwards: drop glitches (0 / stale values).
  let lastOdo: number | null = null;
  for (const s of out) {
    if (s.odoKm !== null && lastOdo !== null && s.odoKm < lastOdo) s.odoKm = lastOdo;
    if (s.odoKm !== null && s.odoKm > 0) lastOdo = s.odoKm;
    else s.odoKm = lastOdo;
  }
  return out;
}

function mergeSnap(a: Snapshot, b: Snapshot): Snapshot {
  const r: Snapshot = { ...a };
  for (const [k, v] of Object.entries(b) as [keyof Snapshot, unknown][]) {
    if (v !== null && v !== undefined) (r as unknown as Record<string, unknown>)[k] = v;
  }
  return r;
}

const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

/**
 * Km a charge added: the car's own range at the reading with the final battery level minus the range at the one with
 * the initial level. Without both, the battery % gained times the km per 1 % the car showed in this charge.
 */
function rangeAdded(readings: Snapshot[], socStart: number, socEnd: number): { km: number | null; estimated: boolean } {
  const known = readings.filter((s) => s.rangeKm !== null && s.rangeKm > 0 && s.soc !== null && s.soc > 0);
  const from = known.find((s) => s.soc === socStart);
  const to = known.findLast((s) => s.soc === socEnd);
  if (from && to) {
    const km = (to.rangeKm as number) - (from.rangeKm as number);
    if (km > 0) return { km: Math.round(km), estimated: false };
  }
  const ref = known[known.length - 1];
  return { km: ref ? Math.round(((socEnd - socStart) * (ref.rangeKm as number)) / (ref.soc as number)) : null, estimated: true };
}

/**
 * Where a charge took place: a position read during it, otherwise the closest in time among the parked readings
 * before and after it with the same odometer (the car had not moved in between).
 */
function placeOf(snaps: Snapshot[], first: number, last: number): { pos: Snapshot & { lat: number; lon: number }; approx: boolean } | null {
  const during = snaps.slice(first, last + 1).find(hasPos);
  if (during) return { pos: during, approx: false };
  const parked = (from: number, step: 1 | -1) => {
    const odo = snaps[from].odoKm;
    if (odo === null) return null;
    for (let i = from + step; i >= 0 && i < snaps.length && snaps[i].odoKm === odo; i += step) {
      const s = snaps[i];
      if (hasPos(s) && (s.speed ?? 0) === 0) return s;
    }
    return null;
  };
  const before = parked(first, -1);
  const after = parked(last, 1);
  const pos = before && after ? (snaps[first].t - before.t <= after.t - snaps[last].t ? before : after) : (before ?? after);
  return pos ? { pos, approx: true } : null;
}

/** Between two readings that `hidden` rejects nothing is concluded: no charge or trip crosses them. */
export function detectCharges(snaps: Snapshot[], capacityKwh: number, price: number | null, hidden: Hidden = () => false): ChargeSession[] {
  const sessions: ChargeSession[] = [];
  let cur: { first: number; last: number; before: Snapshot | null; powers: number[]; explicit: boolean } | null = null;

  const close = () => {
    if (!cur) return;
    const first = snaps[cur.first];
    const last = snaps[cur.last];
    const socStart = Math.min(...[cur.before?.soc, first.soc].filter((v): v is number => v !== null && v !== undefined));
    const socEnd = Math.max(...snaps.slice(cur.first, cur.last + 1).map((s) => s.soc ?? -1));
    const gained = socEnd - socStart;
    if (Number.isFinite(gained) && gained >= 1) {
      const kwh = round((gained / 100) * capacityKwh, 1);
      const start = cur.explicit && first.charging ? first.t : (cur.before?.t ?? first.t);
      const end = last.t;
      const hours = (end - start) / 3_600_000;
      const maxPower = cur.powers.length ? Math.max(...cur.powers) : null;
      const avgPower = hours > 0.05 ? round(kwh / hours, 1) : null;
      const ref = maxPower ?? avgPower;
      const added = rangeAdded([...(cur.before ? [cur.before] : []), ...snaps.slice(cur.first, cur.last + 1)], socStart, socEnd);
      const place = placeOf(snaps, cur.first, cur.last);
      sessions.push({
        start,
        end,
        socStart,
        socEnd,
        kwh,
        maxPowerKw: maxPower,
        avgPowerKw: avgPower,
        kind: ref === null ? null : ref > 22 ? "DC" : "AC",
        lat: place?.pos.lat ?? null,
        lon: place?.pos.lon ?? null,
        placeApprox: place?.approx ?? false,
        approximate: !cur.explicit || end - start > 0 && snaps.slice(cur.first, cur.last + 1).length < 2,
        kmAdded: added.km,
        kmEstimated: added.estimated,
        key: `at:${start}`,
        priceKwh: price,
        ownPrice: false,
        cost: price === null ? null : round(kwh * price, 2),
      });
    }
    cur = null;
  };

  for (let i = 0; i < snaps.length; i++) {
    const s = snaps[i];
    const cut = i > 0 && hidden(snaps[i - 1], s);
    if (cut) close();
    const prev = i > 0 && !cut ? snaps[i - 1] : null;
    const moved = prev && s.odoKm !== null && prev.odoKm !== null && s.odoKm > prev.odoKm + 0.5;
    const socRose = prev && s.soc !== null && prev.soc !== null && s.soc > prev.soc && !moved;
    const isCharging = s.charging === true || Boolean(socRose);
    if (isCharging && !moved) {
      if (!cur) cur = { first: i, last: i, before: prev, powers: [], explicit: s.charging === true };
      cur.last = i;
      if (s.charging === true) cur.explicit = true;
      if (s.chargePowerKw !== null && s.chargePowerKw > 0) cur.powers.push(s.chargePowerKw);
    } else {
      // A reading right after charging ends still belongs to it if SoC is the same.
      if (cur && !moved && s.soc !== null && s.soc >= (snaps[cur.last].soc ?? 0) && s.charging === false) cur.last = i;
      close();
    }
  }
  close();
  return sessions;
}

/** A rise this small, never seen charging, can be the battery settling and not a charge. */
const SURE_GAIN = 3;

/**
 * Average power (kW) that entered the battery in the last charge, for the simulation on Agora. It comes from the power
 * the car gave in that charge; without it, from the energy over the time, if the car was seen charging at both ends of
 * a rise of 5 % or more. Null when that charge says neither: an older one is not used in its place.
 */
export function lastChargePower(snaps: Snapshot[], charges: ChargeSession[], capacityKwh: number): number | null {
  const seen = (c: ChargeSession) => snaps.filter((s) => s.t >= c.start && s.t <= c.end && s.charging === true);
  const last = charges.findLast((c) => c.socEnd - c.socStart >= SURE_GAIN || seen(c).length > 0);
  if (!last) return null;
  const on = seen(last);
  const powers = on.map((s) => s.chargePowerKw).filter((p): p is number => p !== null && p > 0);
  if (powers.length) return round(powers.reduce((sum, p) => sum + p, 0) / powers.length, 1);
  const levels = on.filter((s) => s.soc !== null);
  if (levels.length < 2) return null;
  const [a, b] = [levels[0], levels[levels.length - 1]];
  const gained = (b.soc as number) - (a.soc as number);
  const hours = (b.t - a.t) / 3_600_000;
  return gained >= 5 && hours > 0.05 ? round(((gained / 100) * capacityKwh) / hours, 1) : null;
}

/** A GPS reply BYD sent (by MQTT), kept in the event log. `t` is when it arrived. */
export interface GpsFix {
  t: number;
  lat: number;
  lon: number;
  gpsT: number | null;
}

/**
 * Readings saved without a position get the GPS reply BYD sent within 60 s of them. Older versions of the
 * collector asked for the position but missed the reply when it came only by MQTT; it is still in the event log.
 * Nothing is invented: only real replies are used, and readings that already have a position are left alone.
 */
export function attachFixes(snaps: Snapshot[], fixes: GpsFix[]): Snapshot[] {
  if (!fixes.length) return snaps;
  const sorted = [...fixes].sort((a, b) => a.t - b.t);
  return snaps.map((s) => {
    if (s.lat != null && s.lon != null) return s;
    let best: GpsFix | null = null;
    for (const f of sorted) {
      const d = Math.abs(f.t - s.t);
      if (d <= 60_000 && (!best || d < Math.abs(best.t - s.t))) best = f;
      if (f.t > s.t + 60_000) break;
    }
    return best ? { ...s, lat: best.lat, lon: best.lon, gpsT: best.gpsT ?? best.t } : s;
  });
}

/** The position in a BYD GPS reply (remoteControl push or getGpsInfoResult), if it has a real one. */
export function fixFromGps(gps: unknown, at: number): GpsFix | null {
  const o = (gps ?? {}) as Record<string, unknown>;
  const inner = (x: unknown) => (x && typeof x === "object" ? (x as Record<string, unknown>) : {});
  // Push shape: { data: { respondData: { res, data: { latitude, … } } } }; HTTP shape: { latitude, … }.
  const d = "latitude" in o ? o : inner(inner(inner(o.data).respondData).data);
  const lat = Number(d.latitude);
  const lon = Number(d.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const raw = Number(d.gpsTimeStamp);
  const gpsT = Number.isFinite(raw) && raw > 0 ? (raw < 1e12 ? raw * 1000 : raw) : null;
  return { t: at, lat, lon, gpsT };
}

/** A stored position and when the car's GPS took it (or, without that, when it was received). */
export interface LastGps {
  lat: number;
  lon: number;
  t: number;
}

/** The newest position among the readings and the GPS replies of the event log. */
export function newestFix(snaps: Snapshot[], replies: (GpsFix | null)[]): LastGps | null {
  let best: LastGps | null = null;
  for (const p of [...snaps, ...replies]) {
    if (p?.lat == null || p.lon == null) continue;
    const t = p.gpsT ?? p.t;
    if (!best || t > best.t) best = { lat: p.lat, lon: p.lon, t };
  }
  return best;
}

const hasPos = (s: Snapshot | undefined): s is Snapshot & { lat: number; lon: number } => !!s && s.lat != null && s.lon != null;

/**
 * Where the car was parked before a trip: the start reading's own position, otherwise the closest earlier
 * reading with a position and the same odometer (the car had not moved in between).
 */
function originOf(snaps: Snapshot[], startIdx: number): { pos: Snapshot & { lat: number; lon: number }; approx: boolean } | null {
  const a = snaps[startIdx];
  if (hasPos(a)) return { pos: a, approx: false };
  for (let i = startIdx - 1; i >= 0; i--) {
    const s = snaps[i];
    if (s.odoKm != null && a.odoKm != null && s.odoKm !== a.odoKm) break;
    if (hasPos(s)) return { pos: s, approx: true };
  }
  return null;
}

/**
 * Where the car stopped: a position taken with the car standing still at the arrival odometer, preferring the
 * arrival reading itself, then the next parked readings (until the odometer changes). A position taken while
 * still driving is used only when nothing better exists, and is then marked approximate.
 */
function destinationOf(snaps: Snapshot[], endIdx: number): { pos: Snapshot & { lat: number; lon: number }; approx: boolean } | null {
  const b = snaps[endIdx];
  const parked = (s: Snapshot) => (s.speed ?? 0) === 0;
  if (hasPos(b) && parked(b)) return { pos: b, approx: false };
  for (let i = endIdx + 1; i < snaps.length; i++) {
    const s = snaps[i];
    if (s.odoKm != null && b.odoKm != null && s.odoKm !== b.odoKm) break;
    if (hasPos(s) && parked(s)) return { pos: s, approx: true };
  }
  return hasPos(b) ? { pos: b, approx: true } : null;
}

export function detectTrips(snaps: Snapshot[], capacityKwh: number, price: number | null, hidden: Hidden = () => false): Trip[] {
  const trips: Trip[] = [];
  let startIdx: number | null = null;
  let endIdx = 0;
  let socUsed = 0;
  let socKnown = true;
  let moving = 0;

  const close = () => {
    if (startIdx === null) return;
    const a = snaps[startIdx];
    const b = snaps[endIdx];
    // The last parked reading can be hours before departure: assume the trip
    // began at most one active-poll interval before the first moving reading.
    const firstMoving = snaps[startIdx + 1];
    const gap = firstMoving.t - a.t;
    const startT = gap > ACTIVE_GAP_MS ? firstMoving.t - ACTIVE_GAP_MS : a.t;
    const km = round((b.odoKm ?? 0) - (a.odoKm ?? 0), 1);
    const origin = originOf(snaps, startIdx);
    const dest = destinationOf(snaps, endIdx);
    // Origin, the positions recorded on the way, then the destination: the map always gets both ends it has.
    const path = () => {
      const pts = snaps
        .slice(startIdx as number, endIdx + 1)
        .filter(hasPos)
        .map((s) => ({ lat: s.lat, lon: s.lon, t: s.gpsT ?? s.t }));
      const same = (p: { lat: number; lon: number } | undefined, q: { lat: number; lon: number }) => !!p && p.lat === q.lat && p.lon === q.lon;
      if (origin && !same(pts[0], origin.pos)) pts.unshift({ lat: origin.pos.lat, lon: origin.pos.lon, t: origin.pos.gpsT ?? origin.pos.t });
      if (dest && !same(pts[pts.length - 1], dest.pos)) pts.push({ lat: dest.pos.lat, lon: dest.pos.lon, t: dest.pos.gpsT ?? dest.pos.t });
      return pts;
    };
    if (km >= 0.5) {
      const kwh = socKnown ? round((socUsed / 100) * capacityKwh, 1) : null;
      const lowPrecision = socUsed < 3 || km < 10;
      const hours = (b.t - startT) / 3_600_000;
      trips.push({
        start: startT,
        end: b.t,
        km,
        socStart: a.soc,
        socEnd: b.soc,
        kwh,
        kwhPer100: kwh !== null && km > 0 ? round((kwh / km) * 100, 1) : null,
        avgSpeed: moving >= 2 && hours > 0.02 ? round(km / hours, 0) : null,
        from: origin ? { lat: origin.pos.lat, lon: origin.pos.lon } : null,
        to: dest ? { lat: dest.pos.lat, lon: dest.pos.lon } : null,
        endOdoKm: b.odoKm ?? null,
        key: null,
        priceKwh: price,
        ownPrice: false,
        startAfter: gap > ACTIVE_GAP_MS ? a.t : undefined,
        fromApprox: origin?.approx ?? false,
        toApprox: dest?.approx ?? false,
        path: path(),
        lowPrecision,
        approximate: gap > ACTIVE_GAP_MS || moving < 2,
        cost: price === null || kwh === null ? null : round(kwh * price, 2),
      });
    }
    moving = 0;
    startIdx = null;
    socUsed = 0;
    socKnown = true;
  };

  for (let i = 1; i < snaps.length; i++) {
    const prev = snaps[i - 1];
    const s = snaps[i];
    if (hidden(prev, s)) {
      close();
      continue;
    }
    const moved = s.odoKm !== null && prev.odoKm !== null && s.odoKm > prev.odoKm;
    if (moved) {
      if (startIdx === null) startIdx = i - 1;
      endIdx = i;
      moving++;
      if (s.soc !== null && prev.soc !== null) socUsed += Math.max(0, prev.soc - s.soc);
      else socKnown = false;
    } else if (startIdx !== null) {
      const stillDriving = (s.speed ?? 0) > 0;
      if (!stillDriving || s.t - snaps[endIdx].t > TRIP_BREAK_MS) {
        // Parked: the trip ended at the last reading that moved.
        close();
      }
    }
  }
  close();
  return trips;
}

function dayKey(t: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(t);
}

export function aggregate(
  trips: Trip[],
  charges: ChargeSession[],
  timeZone: string,
  price: number | null,
  keyLen: 7 | 10,
): PeriodStats[] {
  const map = new Map<string, PeriodStats>();
  const get = (t: number) => {
    const key = dayKey(t, timeZone).slice(0, keyLen);
    let p = map.get(key);
    if (!p) map.set(key, (p = { key, km: 0, kwhUsed: 0, kwhCharged: 0, charges: 0, trips: 0, kwhPer100: null, cost: null }));
    return p;
  };
  for (const t of trips) {
    const p = get(t.start);
    p.km += t.km;
    p.kwhUsed += t.kwh ?? 0;
    p.trips++;
  }
  for (const c of charges) {
    const p = get(c.start);
    p.kwhCharged += c.kwh;
    p.charges++;
  }
  return [...map.values()]
    .map((p) => ({
      ...p,
      km: round(p.km, 1),
      kwhUsed: round(p.kwhUsed, 1),
      kwhCharged: round(p.kwhCharged, 1),
      kwhPer100: p.km >= 5 ? round((p.kwhUsed / p.km) * 100, 1) : null,
      cost: price === null ? null : round(p.kwhCharged * price, 2),
    }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

/** A check of the car that found it standing still: saved readings skip these when nothing changed. */
export interface ParkedCheck {
  t: number;
  odoKm: number;
}

function findNum(o: unknown, key: string, depth = 0): number | null {
  if (!o || typeof o !== "object" || depth > 4) return null;
  const rec = o as Record<string, unknown>;
  const v = rec[key];
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  for (const child of Object.values(rec)) {
    const n = findNum(child, key, depth + 1);
    if (n !== null) return n;
  }
  return null;
}

/** Reads a parked check out of a logged event's raw BYD answer (totalMileage with speed 0), at the car's own time when given. */
export function parkedCheckFrom(raw: unknown, at: number): ParkedCheck | null {
  const odo = findNum(raw, "totalMileage");
  const speed = findNum(raw, "speed");
  if (odo === null || odo <= 0 || speed !== 0) return null;
  const carT = findNum(raw, "time");
  const t = carT !== null && carT > 1e9 ? (carT < 1e11 ? carT * 1000 : carT) : at;
  return { t, odoKm: odo };
}

/**
 * Unchanged readings are not saved, so a trip's "left after" can be older than the last check that still saw the
 * car parked. Moves it to the latest such check (same odometer as the departure, before the trip ended).
 */
export function narrowDepartures(trips: Trip[], snaps: Snapshot[], checks: ParkedCheck[]): Trip[] {
  if (!checks.length) return trips;
  return trips.map((trip) => {
    if (trip.startAfter === undefined) return trip;
    const from = snaps.find((s) => s.t === trip.startAfter);
    if (!from || from.odoKm == null) return trip;
    let best = trip.startAfter;
    for (const c of checks) {
      if (c.t > best && c.t < trip.end && Math.abs(c.odoKm - (from.odoKm as number)) < 0.5) best = c.t;
    }
    if (best === trip.startAfter) return trip;
    return { ...trip, startAfter: best, start: Math.max(trip.start, best) };
  });
}
