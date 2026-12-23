import type { Json } from "@/lib/byd/types";

/** Where an event came from. */
export type LiveSource = "mqtt" | "poll" | "refresh" | "system" | "demo";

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
  summary?: string;
  level: "info" | "warning" | "error";
  /** Fields whose value changed compared with the last known state. */
  changes: FieldChange[];
  /** Fields to merge into the page's data. */
  patch?: { realtime?: Json; charging?: Json };
  /** The payload as received (decrypted for MQTT). */
  raw?: unknown;
}
