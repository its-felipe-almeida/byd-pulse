import { readCar } from "@/lib/cloud/car";
import { pullLines, stored } from "@/lib/cloud/mirror";
import type { NextRequest } from "next/server";
import { TRAVEL_NOTE } from "@/lib/settings/schema";
import { CLOUD } from "@/lib/cloud/queue";
import { withLastGps } from "@/lib/history/last-gps";
import { historyFile } from "@/lib/history/store";
import { travelMode } from "@/lib/settings/store";
import { getOverview, peekOverview, shownError, vehicleParam } from "@/lib/byd/service";
import { visibleOverview } from "@/lib/byd/visible";

// Waking the car and polling its answer can take ~30 s.
export const maxDuration = 120;

export const GET = stored(async (request: NextRequest, ctx: RouteContext<"/api/vehicles/[vin]">) => {
  const car = await vehicleParam(ctx.params);
  if ("denied" in car) return car.denied;
  const force = request.nextUrl.searchParams.get("refresh") === "1";
  // Modo Viagem: only Atualizar (manual=1) contacts the car. Any other request gets what the server has, like peek=1.
  const refused = travelMode(car.uid) && !(force && request.nextUrl.searchParams.get("manual") === "1");
  // peek=1: only what the server already holds (cache + live pushes). Never contacts BYD, never wakes the car.
  const peek = request.nextUrl.searchParams.get("peek") === "1";
  if (peek || refused) {
    let hit = peekOverview(car.uid, car.vin);
    if (!hit && CLOUD) {
      await pullLines(historyFile(car.uid, car.vin), false);
      hit = peekOverview(car.uid, car.vin);
    }
    if (hit) return Response.json(visibleOverview(car.admin, await withLastGps(car.uid, hit)));
    return peek ? new Response(null, { status: 204 }) : Response.json({ error: TRAVEL_NOTE }, { status: 409 });
  }
  try {
    const data = await (CLOUD ? readCar(car.uid, car.vin, force) : getOverview(car.uid, car.vin, force));
    return Response.json(visibleOverview(car.admin, await withLastGps(car.uid, data)));
  } catch (err) {
    return Response.json({ error: shownError(car.admin, err) }, { status: 502 });
  }
});
