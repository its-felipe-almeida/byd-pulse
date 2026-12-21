import type { NextRequest } from "next/server";
import { errorMessage, getOverview, peekOverview } from "@/lib/byd/service";

// Waking the car and polling its answer can take ~30 s.
export const maxDuration = 60;

export async function GET(request: NextRequest, ctx: RouteContext<"/api/vehicles/[vin]">) {
  const { vin } = await ctx.params;
  const force = request.nextUrl.searchParams.get("refresh") === "1";
  // peek=1: only what the server already holds (cache + live pushes). Never contacts BYD, never wakes the car.
  if (request.nextUrl.searchParams.get("peek") === "1") {
    const hit = peekOverview(decodeURIComponent(vin));
    return hit ? Response.json(hit) : new Response(null, { status: 204 });
  }
  try {
    return Response.json(await getOverview(decodeURIComponent(vin), force));
  } catch (err) {
    return Response.json({ error: errorMessage(err) }, { status: 502 });
  }
}
