import { stored } from "@/lib/cloud/mirror";
import { currentUser } from "@/lib/auth/session";
import { signedOut } from "@/lib/byd/service";
import { FIREBASE, missingFirebase } from "@/lib/analytics/config";
import { checkFirebase } from "@/lib/integrations/firebase";
import { isHttps } from "@/lib/security/request";
import { isAdmin } from "@/lib/users/registry";
import { pair } from "@/lib/i18n/lang";

/** Asks each outside service, now, whether it accepts this dashboard's configuration. Administrator only. */
export const GET = stored(async (req: Request) => {
  const user = await currentUser();
  if (!user) return signedOut();
  if (!isAdmin(user)) return Response.json({ error: pair("Only the dashboard's administrator can open this page.", "Só o administrador do painel tem acesso a esta página.") }, { status: 403 });
  const origin = `${isHttps(req) ? "https" : "http"}://${req.headers.get("host") ?? new URL(req.url).host}`;
  return Response.json({ firebase: await checkFirebase(origin, FIREBASE, missingFirebase()) }, { headers: { "Cache-Control": "no-store" } });
});
