import { pullLines, stored } from "@/lib/cloud/mirror";
import type { NextRequest } from "next/server";
import { isDemoMode } from "@/lib/byd/config";
import { vehicleParam } from "@/lib/byd/service";
import { demoSnapshots } from "@/lib/history/demo";
import { historyFile, readingsBetween } from "@/lib/history/store";
import type { Snapshot } from "@/lib/history/types";
import { allEvents, eventsFile } from "@/lib/live/bus";
import { attachFixes, fixFromGps, type GpsFix } from "@/lib/history/analytics";

const LOOKBACK_MS = 12 * 3600_000;
const MATCH_MS = 2 * 60_000;

/**
 * The readings behind one trip (GET ?from=ms&to=ms): the last reading before
 * departure plus every reading until arrival, each with what BYD returned.
 * Readings stored before BYD's reply was kept get it from the event log when
 * one was received within two minutes.
 */
export const GET = stored(async (request: NextRequest, ctx: RouteContext<"/api/history/[vin]/readings">) => {
  const car = await vehicleParam(ctx.params);
  if ("denied" in car) return car.denied;
  await Promise.all([pullLines(historyFile(car.uid, car.vin), true), pullLines(eventsFile(car.uid), true)]);
  const { uid, vin } = car;
  const from = Number(request.nextUrl.searchParams.get("from"));
  const to = Number(request.nextUrl.searchParams.get("to"));
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from || to - from > 7 * 86_400_000) {
    return Response.json({ error: "Intervalo inválido" }, { status: 400 });
  }
  const all: Snapshot[] = isDemoMode(uid)
    ? demoSnapshots(60)
        .filter((s) => s.t >= from - LOOKBACK_MS && s.t <= to)
        .map((s) => ({ ...s, raw: demoRaw(s) }))
    : readingsBetween(uid, vin, from - LOOKBACK_MS, to);
  const demo = isDemoMode(uid);
  const events = demo ? [] : allEvents(uid, vin);
  // GPS replies that came only by MQTT (kept in the event log) give readings their position back.
  const fixes = events
    .filter((e) => e.event === "remoteControl")
    .map((e) => fixFromGps(e.raw, e.at))
    .filter((f): f is GpsFix => f !== null);
  const located = attachFixes(all, fixes);
  const before = located.filter((s) => s.t < from - 5 * 60_000);
  const inside = located.filter((s) => s.t >= from - 5 * 60_000);
  // Before the trip: back to the last reading with a position at the starting odometer (the origin).
  const startOdo = before[before.length - 1]?.odoKm ?? null;
  let k = before.length - 1;
  while (k > 0 && before[k].lat == null && before[k - 1].odoKm === startOdo) k--;
  // After it: the first parked reading with a position at the arrival odometer (the destination).
  const last = inside[inside.length - 1];
  const after = demo || !last ? [] : attachFixes(readingsBetween(uid, vin, to + 1, to + 6 * 3600_000), fixes);
  const arrival = after.find((s) => s.odoKm === last?.odoKm && s.lat != null && (s.speed ?? 0) === 0);
  const tail = arrival && !(last.lat != null && (last.speed ?? 0) === 0) ? after.slice(0, after.indexOf(arrival) + 1) : [];
  const readings = [...before.slice(Math.max(0, k)), ...inside, ...tail];

  const missing = readings.filter((s) => !s.raw);
  let fromLog = 0;
  if (missing.length && !demo) {
    const withRaw = events.filter((e) => e.raw && (e.source === "poll" || e.source === "refresh" || e.source === "mqtt"));
    for (const s of missing) {
      let best: { d: number; raw: unknown } | null = null;
      for (const e of withRaw) {
        const d = Math.abs(e.at - s.t);
        if (d <= MATCH_MS && (!best || d < best.d)) best = { d, raw: e.raw };
      }
      if (best) {
        s.raw = best.raw as Snapshot["raw"];
        fromLog++;
      }
    }
  }
  return Response.json({ readings, fromLog }, { headers: { "Cache-Control": "no-store" } });
});

/** Demo readings: a reply shaped like BYD's, built from the simulated values. */
function demoRaw(s: Snapshot): Snapshot["raw"] {
  return {
    realtime: {
      time: Math.round(s.t / 1000),
      elecPercent: s.soc,
      enduranceMileage: s.rangeKm,
      totalMileage: s.odoKm,
      speed: s.speed,
      chargingState: s.charging ? 1 : 0,
      onlineState: 1,
    },
    ...(s.lat != null && s.lon != null ? { gps: { latitude: s.lat, longitude: s.lon, gpsTimeStamp: Math.round(s.t / 1000) } } : {}),
  };
}
