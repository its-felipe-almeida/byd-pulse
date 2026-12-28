import "server-only";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { DATA_DIR, writePrivate } from "@/lib/security/files";
import type { NextReading } from "@/lib/history/types";
import { nextCronReading } from "./pace";
import { prepareUserDir, userFile, type UserId } from "@/lib/users/registry";
import { pair } from "@/lib/i18n/lang";
import type { Said } from "@/lib/i18n/message";

/** What the background reading of the car leaves for the next cron call, which can run on another server. */
export interface SavedStatus {
  /** When the car should be read again (ms). */
  nextAt: number;
  lastPoll: number | null;
  lastError: Said | null;
  mqtt: "off" | "connected" | "error";
  parkFix: Record<string, unknown>;
}

function read<T>(file: string): Partial<T> {
  try {
    if (existsSync(/*turbopackIgnore: true*/ file)) return JSON.parse(readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as Partial<T>;
  } catch {
    // Unreadable: as if it was the first time.
  }
  return {};
}

const statusFile = (uid: UserId) => userFile(uid, "collector.json");
const cronFile = () => path.join(/*turbopackIgnore: true*/ DATA_DIR, "cron.json");

export const savedStatus = (uid: UserId): SavedStatus => ({ nextAt: 0, lastPoll: null, lastError: null, mqtt: "off", parkFix: {}, ...read<SavedStatus>(statusFile(uid)) });
export const savedParkFix = (uid: UserId) => savedStatus(uid).parkFix;

export function saveStatus(uid: UserId, changes: Partial<SavedStatus>): void {
  prepareUserDir(uid);
  writePrivate(statusFile(uid), JSON.stringify({ ...savedStatus(uid), ...changes }));
}

/** The next cron call reads the car, whenever the last reading was. */
export const requestPoll = (uid: UserId) => saveStatus(uid, { nextAt: 0, lastError: null });

export const cronState = () => read<{ at: number; prunedAt: number }>(cronFile());
export const saveCronState = (s: { at: number; prunedAt: number }) => writePrivate(cronFile(), JSON.stringify(s));

/** The cron job calls every 5 minutes; after this long without a call it is not running. */
const CRON_SILENT_MS = 16 * 60_000;

/** Whether the cron job is calling, and when it last did. */
export function schedulerStatus(): { calling: boolean; lastCall: number | null } {
  const at = cronState().at ?? null;
  return { calling: at !== null && Date.now() - at < CRON_SILENT_MS, lastCall: at };
}

/** Same shape as the status of the collector that runs on a computer. */
export function cloudStatus(uid: UserId, pollMinutes: number, wanted: boolean, paused: boolean, travelling: boolean) {
  const s = savedStatus(uid);
  // What the last automatic reading said is no longer a problem: there are none.
  if (travelling) return { running: false, mqtt: s.mqtt, lastPoll: s.lastPoll, lastError: null, pollMinutes, next: { state: "travel", at: null } as NextReading };
  const { calling, lastCall } = schedulerStatus();
  const next: NextReading =
    !wanted || pollMinutes <= 0
      ? { state: "off", at: null }
      : !calling || lastCall === null
        ? { state: "stopped", at: null }
        : paused
          ? { state: "paused", at: null }
          : { state: "on", at: nextCronReading(s.nextAt, lastCall, Date.now()) };
  const lastError = wanted && !calling ? pair("The scheduler isn't calling the dashboard. Check the job on cron-job.org.", "O agendador não está a chamar o painel. Confirma a tarefa no cron-job.org.") : s.lastError;
  return { running: wanted && calling && pollMinutes > 0, mqtt: s.mqtt, lastPoll: s.lastPoll, lastError, pollMinutes, next };
}
