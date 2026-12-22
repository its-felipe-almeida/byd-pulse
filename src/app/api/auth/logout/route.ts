import { cookies } from "next/headers";
import { SESSION_COOKIE, revokeSession, rotateSessionKey } from "@/lib/auth/session";
import { forgetAccountData } from "@/lib/byd/service";
import { readJson } from "@/lib/security/request";
import { applySettings } from "@/lib/settings/apply";

/**
 * End the session (proxy.ts already checked it). With { everywhere: true }
 * every device is signed out; with { forget: true } the BYD account saved by
 * the login page is deleted from this computer too.
 */
export async function POST(req: Request) {
  const body = await readJson(req);
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (body?.forget === true) {
    // An empty value also hides an account left in .env.local, which null would bring back.
    const none = (...keys: string[]) => (keys.some((k) => process.env[k]) ? "" : null);
    await applySettings({ BYD_USERNAME: none("BYD_USERNAME"), BYD_PASSWORD: none("BYD_PASSWORD", "BYD_PASSWORD_BASE64") });
    forgetAccountData();
  }
  if (body?.everywhere === true || body?.forget === true) rotateSessionKey();
  else if (token) revokeSession(token);
  jar.delete(SESSION_COOKIE);
  return Response.json({ ok: true });
}
