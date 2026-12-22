import type { NextRequest } from "next/server";
import { errorMessage, vehicleParam } from "@/lib/byd/service";
import { buildReport } from "@/lib/history/report";

export async function GET(request: NextRequest, ctx: RouteContext<"/api/history/[vin]">) {
  const car = await vehicleParam(ctx.params);
  if ("denied" in car) return car.denied;
  try {
    return Response.json(await buildReport(car.uid, car.vin, request.nextUrl.searchParams.get("period")));
  } catch (err) {
    return Response.json({ error: errorMessage(err) }, { status: 502 });
  }
}
