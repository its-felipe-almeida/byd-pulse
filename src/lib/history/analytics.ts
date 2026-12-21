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

export function normalize(snapshots: Snapshot[]): Snapshot[] {
  const sorted = [...snapshots].filter((s) => s.t > 0).sort((a, b) => a.t - b.t);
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

export function detectCharges(snaps: Snapshot[], capacityKwh: number, price: number | null): ChargeSession[] {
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
      const loc = [cur.before, first, last].find((s) => s?.lat != null && s?.lon != null) ?? null;
      sessions.push({
        start,
        end,
        socStart,
        socEnd,
        kwh,
        maxPowerKw: maxPower,
        avgPowerKw: avgPower,
        kind: ref === null ? null : ref > 22 ? "DC" : "AC",
        lat: loc?.lat ?? null,
        lon: loc?.lon ?? null,
        approximate: !cur.explicit || end - start > 0 && snaps.slice(cur.first, cur.last + 1).length < 2,
        cost: price === null ? null : round(kwh * price, 2),
      });
    }
    cur = null;
  };

  for (let i = 0; i < snaps.length; i++) {
    const s = snaps[i];
    const prev = i > 0 ? snaps[i - 1] : null;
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

export function detectTrips(snaps: Snapshot[], capacityKwh: number, price: number | null): Trip[] {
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
        from: a.lat != null && a.lon != null ? { lat: a.lat, lon: a.lon } : null,
        to: b.lat != null && b.lon != null ? { lat: b.lat, lon: b.lon } : null,
        path: snaps
          .slice(startIdx, endIdx + 1)
          .filter((s) => s.lat != null && s.lon != null)
          .map((s) => ({ lat: s.lat as number, lon: s.lon as number, t: s.gpsT ?? s.t })),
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
