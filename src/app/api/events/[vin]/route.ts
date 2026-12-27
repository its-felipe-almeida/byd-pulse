import type { NextRequest } from "next/server";
import { vehicleParam } from "@/lib/byd/service";
import { visibleEvent } from "@/lib/byd/visible";
import { CLOUD } from "@/lib/cloud/queue";
import { pullLines, stored } from "@/lib/cloud/mirror";
import { allEvents, eventsFile } from "@/lib/live/bus";

const MAX = 5000;

/** GET ?since=<ms>: stored events for the events page, newest last (at most 5000). BYD's payloads and the diagnostics only for the administrator (raw: true). */
export const GET = stored(async (request: NextRequest, ctx: RouteContext<"/api/events/[vin]">) => {
  const car = await vehicleParam(ctx.params);
  if ("denied" in car) return car.denied;
  await pullLines(eventsFile(car.uid), true);
  const since = Number(request.nextUrl.searchParams.get("since") ?? 0) || 0;
  const list = allEvents(car.uid, car.vin).filter((e) => e.at >= since).map((e) => visibleEvent(car.admin, e)).filter((e) => e !== null);
  const events = list.slice(-MAX);
  if (CLOUD) {
    // Vercel refuses answers over 4.5 MB: keep the newest that fit.
    let size = 0;
    let i = events.length;
    while (i > 0 && (size += Buffer.byteLength(JSON.stringify(events[i - 1])) + 1) < 4_000_000) i--;
    events.splice(0, i);
  }
  return Response.json({ total: list.length, truncated: list.length > events.length, raw: car.admin, events });
});
