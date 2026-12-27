import type { LiveEvent } from "./types";

/** True when a remoteControl push is only BYD's reply to our location request, not a command. */
export function isLocationReply(ev: LiveEvent): boolean {
  if (ev.event !== "remoteControl") return false;
  if (ev.location) return true;
  const raw = ev.raw as { data?: { respondData?: { data?: Record<string, unknown> } } } | undefined;
  const d = raw?.data?.respondData?.data;
  return !!d && ("latitude" in d || "longitude" in d);
}
