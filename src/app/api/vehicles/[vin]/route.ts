import type { NextRequest } from "next/server";
import { errorMessage, getOverview, peekOverview, vehicleParam } from "@/lib/byd/service";

// Waking the car and polling its answer can take ~30 s.
export const maxDuration = 60;

export async function GET(request: NextRequest, ctx: RouteContext<"/api/vehicles/[vin]">) {
  const car = await vehicleParam(ctx.params);
  if ("denied" in car) return car.denied;
  const force = request.nextUrl.searchParams.get("refresh") === "1";
  // peek=1: only what the server already holds (cache + live pushes). Never contacts BYD, never wakes the car.
  if (request.nextUrl.searchParams.get("peek") === "1") {
    const hit = peekOverview(car.uid, car.vin);
    return hit ? Response.json(hit) : new Response(null, { status: 204 });
  }
  try {
    return Response.json(await getOverview(car.uid, car.vin, force));
  } catch (err) {
    return Response.json({ error: errorMessage(err) }, { status: 502 });
  }
}
