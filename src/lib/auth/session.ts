import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * Browser sessions for the dashboard. The cookie holds only an expiry and a
 * signature: the BYD e-mail and password stay on this computer. The signing
 * key lives in data/session.key (mode 600) and also signs the current
 * account, so changing account or "Terminar sessão em todo o lado" ends
 * every open session.
 */
export const SESSION_COOKIE = "byd_session";
export const SESSION_DAYS = 30;
const KEY_FILE = path.join(process.cwd(), "data", "session.key");

const g = globalThis as unknown as { bydSessionKey?: Buffer };

function key(): Buffer {
  if (g.bydSessionKey) return g.bydSessionKey;
  if (existsSync(KEY_FILE)) {
    g.bydSessionKey = Buffer.from(readFileSync(KEY_FILE, "utf8").trim(), "hex");
  } else {
    mkdirSync(path.dirname(KEY_FILE), { recursive: true });
    const k = randomBytes(32);
    writeFileSync(KEY_FILE, k.toString("hex"), { mode: 0o600 });
    g.bydSessionKey = k;
  }
  return g.bydSessionKey;
}

/** New key: every session on every device ends. */
export function rotateSessionKey(): void {
  const k = randomBytes(32);
  mkdirSync(path.dirname(KEY_FILE), { recursive: true });
  writeFileSync(KEY_FILE, k.toString("hex"), { mode: 0o600 });
  g.bydSessionKey = k;
}

const sign = (payload: string) => createHmac("sha256", key()).update(payload).digest("base64url");

export function createSession(account: string): string {
  const exp = Date.now() + SESSION_DAYS * 86_400_000;
  return `${exp}.${sign(`${exp}|${account.toLowerCase()}`)}`;
}

export function verifySession(token: string | undefined, account: string): boolean {
  if (!token) return false;
  const [expRaw, sig] = token.split(".");
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < Date.now() || !sig) return false;
  const want = Buffer.from(sign(`${exp}|${account.toLowerCase()}`));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

export function sameSecret(a: string, b: string): boolean {
  const ha = createHmac("sha256", "cmp").update(a).digest();
  const hb = createHmac("sha256", "cmp").update(b).digest();
  return timingSafeEqual(ha, hb);
}
