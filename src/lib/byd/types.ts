import type { LastGps } from "@/lib/history/analytics";
import type { Said } from "@/lib/i18n/message";

export type Json = Record<string, unknown>;

/** Everything the dashboard shows for one car. Raw BYD payloads are kept as-is. */
export interface VehicleOverview {
  vin: string;
  vehicle: Json;
  realtime: Json | null;
  gps: Json | null;
  /** When gps has no position: the last one stored, and when it was taken (null when there was never one). */
  lastGps?: LastGps | null;
  energy: Json | null;
  charging: Json | null;
  maintenance: Json[] | null;
  /** Unread inbox messages (charging started/stopped, alerts). */
  notifications: Json[] | null;
  /** Section -> error message, for sections that failed. */
  errors: Record<string, Said>;
  fetchedAt: number;
  /** Last time a BYD push (MQTT) changed these fields, if after fetchedAt. */
  liveAt?: number;
  cached?: boolean;
  /** Built from the last reading saved in the history (no reading in memory, e.g. after a restart). */
  saved?: boolean;
  /** When this server received the reading (fetchedAt can be the car's own, older, time). */
  readAt?: number;
  /** Every BYD field is here, for "All data": only in the administrator's answers (see visible.ts). */
  allData?: boolean;
}
