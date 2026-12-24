import { analyticsCode } from "@/lib/analytics/person";
import { currentUser } from "@/lib/auth/session";
import { signedOut } from "@/lib/byd/service";
import { stored } from "@/lib/cloud/mirror";

/** The signed-in person's code for Google Analytics. The page only asks for it after consent. */
export const GET = stored(async () => {
  const user = await currentUser();
  if (!user) return signedOut();
  return Response.json({ analyticsCode: analyticsCode(user.id) }, { headers: { "Cache-Control": "no-store" } });
});
