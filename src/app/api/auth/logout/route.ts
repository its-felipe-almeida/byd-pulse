import { cookies } from "next/headers";
import { SESSION_COOKIE, rotateSessionKey } from "@/lib/auth/session";
import { applySettings } from "@/lib/settings/apply";

/**
 * End the session. With { everywhere: true } every device is signed out;
 * with { forget: true } the BYD e-mail and password saved by the login page
 * are deleted from this computer too.
 */
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin || new URL(origin).host !== (req.headers.get("x-forwarded-host") ?? req.headers.get("host"))) {
    return Response.json({ error: "Pedido recusado" }, { status: 403 });
  }
  const body = (await req.json().catch(() => ({}))) as { everywhere?: boolean; forget?: boolean };
  if (body.forget) await applySettings({ BYD_USERNAME: null, BYD_PASSWORD: null });
  if (body.everywhere || body.forget) rotateSessionKey();
  (await cookies()).delete(SESSION_COOKIE);
  return Response.json({ ok: true });
}
