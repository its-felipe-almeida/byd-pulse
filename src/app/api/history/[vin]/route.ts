import { pullLines, stored } from "@/lib/cloud/mirror";
import type { NextRequest } from "next/server";
import { errorMessage, vehicleParam } from "@/lib/byd/service";
import { historyFile } from "@/lib/history/store";
import { eventsFile } from "@/lib/live/bus";
import { buildReport } from "@/lib/history/report";

export const GET = stored(async (request: NextRequest, ctx: RouteContext<"/api/history/[vin]">) => {
  const car = await vehicleParam(ctx.params);
  if ("denied" in car) return car.denied;
  await Promise.all([pullLines(historyFile(car.uid, car.vin), true), pullLines(eventsFile(car.uid), true)]);
  try {
    return Response.json(await buildReport(car.uid, car.vin, request.nextUrl.searchParams.get("period")));
  } catch (err) {
    return Response.json({ error: errorMessage(err) }, { status: 502 });
  }
});
