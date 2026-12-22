import type { NextRequest } from "next/server";
import { errorMessage, getClient, listVehiclesOrSaved } from "@/lib/byd/service";
import { loginBlockedUntil } from "@/lib/byd/client";

export async function GET(request: NextRequest) {
  const force = request.nextUrl.searchParams.get("refresh") === "1";
  try {
    const res = await listVehiclesOrSaved(force);
    // Tells the page not to ask the car while BYD logins are paused.
    const loginPausedUntil = getClient().hasSession() ? null : loginBlockedUntil(getClient().config);
    return Response.json({ ...res, loginPausedUntil });
  } catch (err) {
    return Response.json({ error: errorMessage(err) }, { status: 502 });
  }
}
