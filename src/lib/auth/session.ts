import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { cookies } from "next/headers";
import { VIEW } from "@/lib/auth/admin-hint";
import { cloudKeys } from "@/lib/cloud/mirror";
import { CLOUD } from "@/lib/cloud/queue";
import { DATA_DIR, writePrivate } from "@/lib/security/files";
import { setting } from "@/lib/settings/store";
import { isAdmin, registry, type User } from "@/lib/users/registry";
import { pair } from "@/lib/i18n/lang";
import { Failure } from "@/lib/i18n/message";

/**
 * Browser sessions for the dashboard. The cookie holds an expiry, the person's
 * id and a signature: the BYD e-mail and password stay on this computer. The
 * signing key lives in data/session.key (mode 600) and also signs the person's
 * own salt, so a new password, or signing out everywhere, ends every
 * session of that person and nobody else's. Signing out also puts the cookie
 * on a list of ended sessions, so a copy of it stops working too.
 */
export const SESSION_COOKIE = "byd_session";
export const SESSION_DAYS = 30;
const KEY_FILE = path.join(DATA_DIR, "session.key");

const REVOKED_FILE = path.join(DATA_DIR, "revoked-sessions.json");

const g = globalThis as unknown as { bydSessionKey?: Buffer; bydRevoked?: Map<string, number> };

function key(): Buffer {
  if (CLOUD) return cloudKeys().cookies; // the same on every server
  if (g.bydSessionKey) return g.bydSessionKey;
  if (!existsSync(KEY_FILE)) writePrivate(KEY_FILE, randomBytes(32).toString("hex"));
  const k = Buffer.from(readFileSync(KEY_FILE, "utf8").trim(), "hex");
  if (k.length < 32) throw new Failure(pair("data/session.key is damaged", "data/session.key está danificado"));
  return (g.bydSessionKey = k);
}

/** Ended sessions (hash of the cookie and when it would have expired). */
function revoked(): Map<string, number> {
  if (!g.bydRevoked) {
    g.bydRevoked = new Map();
    try {
      if (existsSync(REVOKED_FILE)) g.bydRevoked = new Map(Object.entries(JSON.parse(readFileSync(REVOKED_FILE, "utf8")) as Record<string, number>));
    } catch {
      // Unreadable: start over.
    }
  }
  return g.bydRevoked;
}

const fingerprint = (token: string) => createHash("sha256").update(token).digest("hex");

/** End one session for good. Only call it with a cookie that sessionUser accepted. */
export function revokeSession(token: string): void {
  const list = revoked();
  for (const [k, exp] of list) if (exp < Date.now()) list.delete(k);
  list.set(fingerprint(token), Number(token.split(".")[0]));
  writePrivate(REVOKED_FILE, JSON.stringify(Object.fromEntries(list)));
}

const sign = (payload: string) => createHmac("sha256", key()).update(payload).digest("base64url");

const signature = (exp: number, user: User) => sign(`${exp}|${user.id}|${user.salt}`);

export function createSession(user: User): string {
  // A few random ms keep two sessions opened at the same instant apart, so ending one keeps the other.
  const exp = Date.now() + SESSION_DAYS * 86_400_000 + randomInt(60_000);
  return `${exp}.${user.id}.${signature(exp, user)}`;
}

/** Who a session cookie belongs to, or null when it is not valid (any more). */
export function sessionUser(token: string | undefined): User | null {
  if (!token) return null;
  const [expRaw, id, sig, extra] = token.split(".");
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < Date.now() || !sig || extra !== undefined || expRaw !== String(exp)) return null;
  const user = registry().users.find((u) => u.id === id);
  if (!user) return null;
  const want = Buffer.from(signature(exp, user));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got) || revoked().has(fingerprint(token))) return null;
  // The BYD account was forgotten (/api/auth/logout): sign in again.
  if (!(setting(user.id, "BYD_USERNAME") ?? "").trim() || !(setting(user.id, "BYD_PASSWORD") ?? "").trim()) return null;
  return user;
}

/** The signed-in person of the request being answered. API routes ask here, never the browser. */
export async function currentUser(): Promise<User | null> {
  const jar = await cookies();
  const user = sessionUser(jar.get(SESSION_COOKIE)?.value);
  return user && asSeen(user, jar.get(VIEW)?.value);
}

/** The administrator who chose to see the dashboard as somebody else is a guest in every answer. Nobody else changes. */
export function asSeen(user: User, view: string | undefined): User {
  return view === "1" && isAdmin(user) ? { ...user, role: "member", viewing: true } : user;
}

export function sameSecret(a: string, b: string): boolean {
  const ha = createHmac("sha256", "cmp").update(a).digest();
  const hb = createHmac("sha256", "cmp").update(b).digest();
  return timingSafeEqual(ha, hb);
}

/** Cookie attributes, the same wherever it is set. */
export function sessionCookie(https: boolean) {
  return { httpOnly: true, sameSite: "lax" as const, secure: https, path: "/", maxAge: SESSION_DAYS * 86_400 };
}
