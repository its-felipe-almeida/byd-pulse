import { readCar } from "@/lib/cloud/car";
import { pullLines, stored } from "@/lib/cloud/mirror";
import type { NextRequest } from "next/server";
import { CLOUD } from "@/lib/cloud/queue";
import { historyFile } from "@/lib/history/store";
import { errorMessage, getOverview, peekOverview, vehicleParam } from "@/lib/byd/service";
import { visibleOverview } from "@/lib/byd/visible";

// Waking the car and polling its answer can take ~30 s.
export const maxDuration = 120;

export const GET = stored(async (request: NextRequest, ctx: RouteContext<"/api/vehicles/[vin]">) => {
  const car = await vehicleParam(ctx.params);
  if ("denied" in car) return car.denied;
  const force = request.nextUrl.searchParams.get("refresh") === "1";
  // peek=1: only what the server already holds (cache + live pushes). Never contacts BYD, never wakes the car.
  if (request.nextUrl.searchParams.get("peek") === "1") {
    let hit = peekOverview(car.uid, car.vin);
    if (!hit && CLOUD) {
      await pullLines(historyFile(car.uid, car.vin), false);
      hit = peekOverview(car.uid, car.vin);
    }
    return hit ? Response.json(visibleOverview(car.admin, hit)) : new Response(null, { status: 204 });
  }
  try {
    const data = await (CLOUD ? readCar(car.uid, car.vin, force) : getOverview(car.uid, car.vin, force));
    return Response.json(visibleOverview(car.admin, data));
  } catch (err) {
    return Response.json({ error: errorMessage(err) }, { status: 502 });
  }
});
