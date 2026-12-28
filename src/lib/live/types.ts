import type { Json } from "@/lib/byd/types";
import type { Said } from "@/lib/i18n/message";

/** Where an event came from. */
export type LiveSource = "mqtt" | "poll" | "refresh" | "system";

export interface FieldChange {
  section: "realtime" | "charging";
  key: string;
  from: string | number | boolean | null;
  to: string | number | boolean | null;
  /** For a time sent as hours and minutes: the half that did not change (see pairs.ts). */
  other?: number;
}

/** One thing the server received about the car, as shown in the live event log. */
export interface LiveEvent {
  id: number;
  at: number;
  vin: string | null;
  source: LiveSource;
  /** BYD push name (vehicleInfo, vehicleStatusPush, smartCharge, remoteControl…) or an internal name. */
  event: string;
  summary?: Said;
  level: "info" | "warning" | "error";
  /** Fields whose value changed compared with the last known state. */
  changes: FieldChange[];
  /** Fields to merge into the page's data. */
  patch?: { realtime?: Json; charging?: Json };
  /** The payload as received (decrypted for MQTT). Only the administrator's browser gets it (byd/visible.ts). */
  raw?: unknown;
  /** Stands for `raw` in what other people get: this push only brought the location. */
  location?: true;
}
