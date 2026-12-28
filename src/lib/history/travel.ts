import "server-only";
import { existsSync, readFileSync } from "node:fs";
import { writePrivate } from "@/lib/security/files";
import { prepareUserDir, userFile, type UserId } from "@/lib/users/registry";
import type { TravelInterval } from "./gaps";

/** When a person had Travel Mode on, so that the history does not guess what the car did meanwhile. */
const file = (uid: UserId) => userFile(uid, "travel.json");

export function travelIntervals(uid: UserId): TravelInterval[] {
  try {
    if (existsSync(/*turbopackIgnore: true*/ file(uid))) return JSON.parse(readFileSync(/*turbopackIgnore: true*/ file(uid), "utf8")) as TravelInterval[];
  } catch {
    // Unreadable: as if it was never on.
  }
  return [];
}

function save(uid: UserId, list: TravelInterval[]): void {
  prepareUserDir(uid);
  writePrivate(file(uid), JSON.stringify(list));
}

/** Travel Mode was just turned on or off. */
export function noteTravel(uid: UserId, on: boolean): void {
  const list = travelIntervals(uid);
  const open = list.find((i) => i.to === null);
  if (on && !open) save(uid, [...list, { from: Date.now(), to: null }]);
  else if (!on && open) {
    open.to = Date.now();
    save(uid, list);
  }
}

/**
 * The first reading after Travel Mode. Kept apart because a reading equal to the last one is not saved in the
 * history, and without it a trip made later would look like one made while the mode was on.
 */
export function noteSeen(uid: UserId, vin: string, soc: number | null, odoKm: number | null): void {
  if (soc === null || odoKm === null) return;
  const list = travelIntervals(uid);
  if (!list.length || list[list.length - 1].to === null) return;
  const missing = list.filter((i) => !i.seen?.[vin]);
  if (!missing.length) return;
  for (const i of missing) i.seen = { ...i.seen, [vin]: { soc, odoKm } };
  save(uid, list);
}
