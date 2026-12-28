import type { Json, VehicleOverview } from "@/lib/byd/types";
import type { Said } from "@/lib/i18n/message";

export type VehiclesResponse = { vehicles: Json[]; error?: Said; loginPausedUntil?: number | null; travelMode?: boolean };

/** The longest wait for something the server already has. */
export const ANSWER_MS = 30_000;

/** Reading the car takes longer: up to 45 s for its turn, plus the car. After this, Refresh can be used again. */
export const READ_MS = 180_000;

/**
 * One request per URL at a time: React's development mode runs effects twice
 * on mount, and both runs then share the same answer.
 */
const inflight = new Map<string, Promise<unknown>>();

export function getJson<T>(url: string): Promise<T> {
  let p = inflight.get(url) as Promise<T> | undefined;
  if (!p) {
    // A request cut off while the phone slept may never answer: without a limit it would hold back every later one.
    p = fetch(url, { signal: AbortSignal.timeout(ANSWER_MS) }).then((r) => r.json() as Promise<T>);
    inflight.set(url, p);
    void p.finally(() => inflight.delete(url)).catch(() => {});
  }
  return p;
}

export type OverviewResponse = VehicleOverview & { cached?: boolean; error?: Said };
