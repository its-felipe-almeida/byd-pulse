import "server-only";
import { pullLines } from "@/lib/cloud/mirror";
import { allEvents, eventsFile, recentEvents } from "@/lib/live/bus";
import type { LiveEvent } from "@/lib/live/types";
import type { UserId } from "@/lib/users/registry";
import type { VehicleOverview } from "@/lib/byd/types";
import { fixFromGps, newestFix, type LastGps } from "./analytics";
import { historyFile, readSnapshots } from "./store";

/** The newest stored position of a car: in its readings, or in a GPS reply that came only by MQTT. */
async function lastGps(uid: UserId, vin: string): Promise<LastGps | null> {
  const find = async (all: boolean) => {
    await Promise.all([pullLines(historyFile(uid, vin), all), pullLines(eventsFile(uid), all)]);
    const events: LiveEvent[] = all ? allEvents(uid, vin) : recentEvents(uid, vin, Infinity);
    const replies = events.filter((e) => e.event === "remoteControl" && e.vin === vin).map((e) => fixFromGps(e.raw, e.at));
    return newestFix(readSnapshots(uid, vin), replies);
  };
  // The newest lines nearly always have one; the whole history is read only when they don't.
  return (await find(false)) ?? find(true);
}

/** A reading without a position goes with the last one stored and its time. Never contacts BYD or the car. */
export async function withLastGps<T extends VehicleOverview>(uid: UserId, data: T): Promise<T> {
  if (fixFromGps(data.gps, 0)) return data;
  try {
    return { ...data, lastGps: await lastGps(uid, data.vin) };
  } catch (err) {
    // The rest of the reading is worth showing without it.
    console.error("[byd-pulse] última posição:", (err as Error).message);
    return data;
  }
}
