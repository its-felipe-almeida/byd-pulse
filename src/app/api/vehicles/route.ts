import { stored } from "@/lib/cloud/mirror";
import type { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth/session";
import { errorMessage, getClient, listVehiclesOrSaved, signedOut } from "@/lib/byd/service";
import { isDemoMode } from "@/lib/byd/config";
import { travelMode } from "@/lib/settings/store";
import { loginBlockedUntil } from "@/lib/byd/client";
import { visibleVehicles } from "@/lib/byd/visible";
import { isAdmin } from "@/lib/users/registry";

export const GET = stored(async (request: NextRequest) => {
  const user = await currentUser();
  if (!user) return signedOut();
  const force = request.nextUrl.searchParams.get("refresh") === "1";
  try {
    const res = await listVehiclesOrSaved(user.id, force);
    // Tells the page not to ask the car while BYD logins are paused.
    const loginPausedUntil = getClient(user.id).hasSession() ? null : loginBlockedUntil(getClient(user.id).config);
    return Response.json({ ...res, vehicles: visibleVehicles(isAdmin(user), res.vehicles), loginPausedUntil, travelMode: travelMode(user.id) && !isDemoMode(user.id) });
  } catch (err) {
    return Response.json({ error: errorMessage(err) }, { status: 502 });
  }
});
