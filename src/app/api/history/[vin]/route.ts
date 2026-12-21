import type { NextRequest } from "next/server";
import { errorMessage } from "@/lib/byd/service";
import { buildReport } from "@/lib/history/report";

export async function GET(_request: NextRequest, ctx: RouteContext<"/api/history/[vin]">) {
  const { vin } = await ctx.params;
  try {
    return Response.json(await buildReport(decodeURIComponent(vin)));
  } catch (err) {
    return Response.json({ error: errorMessage(err) }, { status: 502 });
  }
}
