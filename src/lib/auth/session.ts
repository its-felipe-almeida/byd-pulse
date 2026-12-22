import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PRIVATE_DIR, PRIVATE_FILE } from "@/lib/security/files";
import { setting } from "@/lib/settings/store";

/**
 * Browser sessions for the dashboard. The cookie holds only an expiry and a
 * signature: the BYD e-mail and password stay on this computer. The signing
 * key lives in data/session.key (mode 600) and also signs the current
 * account, so changing account or "Terminar sessão em todo o lado" ends
 * every open session. Signing out also puts the cookie on a list of ended
 * sessions, so a copy of it stops working too.
 */
export const SESSION_COOKIE = "byd_session";
export const SESSION_DAYS = 30;
const KEY_FILE = path.join(process.cwd(), "data", "session.key");

const REVOKED_FILE = path.join(process.cwd(), "data", "revoked-sessions.json");

const g = globalThis as unknown as { bydSessionKey?: Buffer; bydRevoked?: Map<string, number> };

function key(): Buffer {
  if (g.bydSessionKey) return g.bydSessionKey;
  if (existsSync(KEY_FILE)) {
    g.bydSessionKey = Buffer.from(readFileSync(KEY_FILE, "utf8").trim(), "hex");
  } else {
    rotateSessionKey();
  }
  return g.bydSessionKey!;
}

/** New key: every session on every device ends. */
export function rotateSessionKey(): void {
  const k = randomBytes(32);
  mkdirSync(path.dirname(KEY_FILE), PRIVATE_DIR);
  writeFileSync(KEY_FILE, k.toString("hex"), PRIVATE_FILE);
  g.bydSessionKey = k;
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

/** End one session for good. Only call it with a cookie that verifySession accepted. */
export function revokeSession(token: string): void {
  const list = revoked();
  for (const [k, exp] of list) if (exp < Date.now()) list.delete(k);
  list.set(fingerprint(token), Number(token.split(".")[0]));
  mkdirSync(path.dirname(REVOKED_FILE), PRIVATE_DIR);
  const tmp = `${REVOKED_FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(Object.fromEntries(list)), PRIVATE_FILE);
  renameSync(tmp, REVOKED_FILE);
}

const sign = (payload: string) => createHmac("sha256", key()).update(payload).digest("base64url");

export function createSession(account: string): string {
  // A few random ms keep two sessions opened at the same instant apart, so ending one keeps the other.
  const exp = Date.now() + SESSION_DAYS * 86_400_000 + randomInt(60_000);
  return `${exp}.${sign(`${exp}|${account.toLowerCase()}`)}`;
}

export function verifySession(token: string | undefined, account: string): boolean {
  if (!token) return false;
  const [expRaw, sig, extra] = token.split(".");
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < Date.now() || !sig || extra !== undefined || expRaw !== String(exp)) return false;
  const want = Buffer.from(sign(`${exp}|${account.toLowerCase()}`));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got) && !revoked().has(fingerprint(token));
}

export function sameSecret(a: string, b: string): boolean {
  const ha = createHmac("sha256", "cmp").update(a).digest();
  const hb = createHmac("sha256", "cmp").update(b).digest();
  return timingSafeEqual(ha, hb);
}

/** The browser's session is still good for the saved account. */
export function hasValidSession(cookie: string | undefined): boolean {
  const account = (setting("BYD_USERNAME") ?? "").trim();
  if (!account || !(setting("BYD_PASSWORD") ?? "").trim()) return false;
  return verifySession(cookie, account);
}

/** Cookie attributes, the same wherever it is set. */
export function sessionCookie(https: boolean) {
  return { httpOnly: true, sameSite: "lax" as const, secure: https, path: "/", maxAge: SESSION_DAYS * 86_400 };
}
