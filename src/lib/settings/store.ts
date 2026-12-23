import { existsSync, readFileSync, statSync } from "node:fs";
import { seal, unseal } from "@/lib/security/secret";
import { writePrivate } from "@/lib/security/files";
import { getUser, normalizeEmail, prepareUserDir, userFile, userState, type UserId } from "@/lib/users/registry";
import { SETTINGS, type SettingView } from "./schema";

/**
 * Each person's settings live in data/users/<id>/settings.json and win over
 * .env.local. The BYD password is encrypted in it (security/secret.ts) and
 * secrets are never sent to the browser.
 */
const KEYS = new Set(SETTINGS.map((s) => s.key));
const SEALED = "BYD_PASSWORD_SEALED";
const purpose = (uid: UserId) => `${uid}:password`;

interface Loaded {
  stamp: string;
  data: Record<string, string>;
  /** The encrypted password as stored, when it cannot be opened with this computer's key. */
  unopened?: string;
}
const memory = (uid: UserId) => userState<{ loaded?: Loaded }>(uid, "settings", () => ({}));

function load(uid: UserId): Loaded {
  const file = userFile(uid, "settings.json");
  const mem = memory(uid);
  try {
    if (!existsSync(/*turbopackIgnore: true*/ file)) return { stamp: "", data: {} };
    const st = statSync(/*turbopackIgnore: true*/ file);
    const stamp = `${st.ino}:${st.mtimeMs}:${st.size}`;
    if (mem.loaded?.stamp === stamp) return mem.loaded;
    const raw = JSON.parse(readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as Record<string, unknown>;
    const next: Loaded = { stamp, data: {} };
    for (const [k, v] of Object.entries(raw)) if (KEYS.has(k) && typeof v === "string") next.data[k] = v;
    const sealed = raw[SEALED];
    if (typeof sealed === "string") {
      const password = unseal(sealed, purpose(uid));
      if (password === null) next.unopened = sealed;
      else next.data.BYD_PASSWORD = password;
    }
    return (mem.loaded = next);
  } catch {
    return { stamp: "", data: {} };
  }
}

const read = (uid: UserId) => load(uid).data;

/** The settings file's content, with the password encrypted. */
export function sealSettings(uid: UserId, data: Record<string, string>, unopened?: string): string {
  const { BYD_PASSWORD: password, ...rest } = data;
  const out: Record<string, string> = rest;
  if (password) out[SEALED] = seal(password, purpose(uid));
  else if (password === "") out.BYD_PASSWORD = ""; // hides the one in .env.local
  else if (unopened) out[SEALED] = unopened;
  return JSON.stringify(out, null, 2);
}

/** Keys of .env.local that describe one person, not the server. */
const ACCOUNT = new Set(["BYD_USERNAME", "BYD_PASSWORD"]);
const OWNER_ONLY = new Set(SETTINGS.filter((s) => s.section === "battery").map((s) => s.key));

function fromEnv(uid: UserId | null, key: string): string | undefined {
  // Each person turns it on for their own car, and travel.json has to know when.
  if (key === "BYD_TRAVEL_MODE") return undefined;
  if (uid && (ACCOUNT.has(key) || OWNER_ONLY.has(key))) {
    const user = getUser(uid);
    // The account in .env.local belongs to whoever has its e-mail, and to nobody else.
    if (ACCOUNT.has(key) && normalizeEmail(process.env.BYD_USERNAME ?? "") !== user?.email) return undefined;
    if (OWNER_ONLY.has(key) && user?.role !== "owner") return undefined;
  } else if (!uid && ACCOUNT.has(key)) return undefined;
  if (key === "BYD_PASSWORD" && process.env.BYD_PASSWORD_BASE64) {
    return Buffer.from(process.env.BYD_PASSWORD_BASE64.trim(), "base64").toString("utf8");
  }
  return process.env[key];
}

/** A person's setting: theirs, else .env.local's, else undefined. Without a person (somebody signing in for the first time), only .env.local's. */
export function setting(uid: UserId | null, key: string): string | undefined {
  const own = uid ? read(uid)[key] : undefined;
  return own ?? fromEnv(uid, key);
}

/** On/off settings: "1", "true", "yes", "on" are on; empty uses the default. */
export function flag(uid: UserId | null, key: string): boolean {
  const def = SETTINGS.find((s) => s.key === key);
  const raw = (setting(uid, key) ?? "").trim().toLowerCase();
  const v = raw === "" ? (def?.fallback ?? "0") : raw;
  return ["1", "true", "yes", "on"].includes(v);
}

/** Modo Viagem: only the Atualizar button may contact the car, nothing may do it by itself. */
export const travelMode = (uid: UserId) => flag(uid, "BYD_TRAVEL_MODE");

/** A number setting, or the fallback when it is empty or invalid. */
export function numSetting(uid: UserId, key: string, fallback: number): number {
  const raw = setting(uid, key);
  if (raw === undefined || raw.trim() === "") return fallback;
  const n = Number(raw.replace(",", "."));
  return Number.isFinite(n) ? n : fallback;
}

export function settingsView(uid: UserId): SettingView[] {
  const page = read(uid);
  return SETTINGS.map((def) => {
    const fromPage = page[def.key] !== undefined;
    const raw = fromPage ? page[def.key] : setting(uid, def.key);
    const source = fromPage ? "page" : raw !== undefined && raw !== "" ? "env" : "default";
    if (def.kind === "secret") return { key: def.key, value: "", source, isSet: !!raw };
    const value = def.kind === "toggle" ? (flag(uid, def.key) ? "1" : "0") : (raw ?? def.fallback);
    return { key: def.key, value, source };
  });
}

/** The page's own values (with secrets), to roll back a failed change. */
export function pageValues(uid: UserId): Record<string, string> {
  return { ...read(uid) };
}

export function replacePageValues(uid: UserId, data: Record<string, string>): void {
  write(uid, data);
}

function write(uid: UserId, data: Record<string, string>, keepUnopened = true): void {
  prepareUserDir(uid);
  writePrivate(userFile(uid, "settings.json"), sealSettings(uid, data, keepUnopened ? load(uid).unopened : undefined));
  memory(uid).loaded = undefined;
}

/** Apply changes: a string sets the value, null goes back to .env.local / the default. */
export function saveSettings(uid: UserId, changes: Record<string, string | null>): string[] {
  const data = { ...read(uid) };
  const changed: string[] = [];
  for (const [k, v] of Object.entries(changes)) {
    if (!KEYS.has(k)) continue;
    if (v === null) {
      if (k in data) changed.push(k);
      delete data[k];
    } else if (data[k] !== v && setting(uid, k) !== v) {
      data[k] = v;
      changed.push(k);
    } else {
      data[k] = v;
    }
  }
  write(uid, data, !("BYD_PASSWORD" in changes));
  return changed;
}
