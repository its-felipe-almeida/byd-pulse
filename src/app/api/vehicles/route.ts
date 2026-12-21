import type { NextRequest } from "next/server";
import { errorMessage, listVehiclesOrSaved } from "@/lib/byd/service";

export async function GET(request: NextRequest) {
  const force = request.nextUrl.searchParams.get("refresh") === "1";
  try {
    return Response.json(await listVehiclesOrSaved(force));
  } catch (err) {
    return Response.json({ error: errorMessage(err) }, { status: 502 });
  }
}
