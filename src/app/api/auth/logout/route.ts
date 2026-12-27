import { changingPeople, stored } from "@/lib/cloud/mirror";
import { cookies } from "next/headers";
import { VIEW } from "@/lib/auth/admin-hint";
import { SESSION_COOKIE, currentUser, revokeSession } from "@/lib/auth/session";
import { forgetAccountData, signedOut } from "@/lib/byd/service";
import { readJson } from "@/lib/security/request";
import { applySettings } from "@/lib/settings/apply";
import { endSessions } from "@/lib/users/registry";

/**
 * End the session. With { everywhere: true } this person is signed out on every
 * device; with { forget: true } their BYD account is deleted from this computer
 * too. Nobody else is affected, and they can sign in again later.
 */
export const POST = stored(async (req: Request) => {
  const user = await currentUser();
  if (!user) return signedOut();
  const body = await readJson(req);
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (body?.forget === true) {
    // An empty value also hides an account left in .env.local, which null would bring back.
    const none = (...keys: string[]) => (keys.some((k) => process.env[k]) ? "" : null);
    await applySettings(user.id, { BYD_USERNAME: none("BYD_USERNAME"), BYD_PASSWORD: none("BYD_PASSWORD", "BYD_PASSWORD_BASE64") });
    forgetAccountData(user.id);
  }
  if (body?.everywhere === true || body?.forget === true) await changingPeople(() => endSessions(user.id));
  else if (token) revokeSession(token);
  jar.delete(SESSION_COOKIE);
  jar.delete(VIEW);
  return Response.json({ ok: true });
});
