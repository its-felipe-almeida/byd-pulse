import type { NextRequest } from "next/server";
import { vehicleParam } from "@/lib/byd/service";
import { allEvents } from "@/lib/live/bus";

const MAX = 5000;

/** GET ?since=<ms>: stored events for the events page, newest last (at most 5000). */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/events/[vin]">) {
  const car = await vehicleParam(ctx.params);
  if ("denied" in car) return car.denied;
  const since = Number(request.nextUrl.searchParams.get("since") ?? 0) || 0;
  const list = allEvents(car.uid, car.vin).filter((e) => e.at >= since);
  return Response.json({ total: list.length, truncated: list.length > MAX, events: list.slice(-MAX) });
}
