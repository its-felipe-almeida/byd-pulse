import { stored } from "@/lib/cloud/mirror";
import type { NextRequest } from "next/server";
import { CLOUD } from "@/lib/cloud/queue";
import { isDemoMode } from "@/lib/byd/config";
import { errorMessage, vehicleParam } from "@/lib/byd/service";
import { quickPoll } from "@/lib/history/collector";

// Asking the car and waiting for its answer can take ~30 s.
export const maxDuration = 60;

/**
 * POST: light realtime check for an open page (no GPS). The result reaches the
 * page through the live stream; throttled server-side so several tabs share one check.
 */
export const POST = stored(async (_request: NextRequest, ctx: RouteContext<"/api/vehicles/[vin]/realtime">) => {
  const car = await vehicleParam(ctx.params);
  if ("denied" in car) return car.denied;
  if (CLOUD) return Response.json({ skipped: true }); // one full reading at a time: see cloud/car.ts
  if (isDemoMode(car.uid)) return Response.json({ skipped: true, demo: true });
  try {
    return Response.json(await quickPoll(car.uid, car.vin));
  } catch (err) {
    return Response.json({ error: errorMessage(err) }, { status: 502 });
  }
});
