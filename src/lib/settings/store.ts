import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PRIVATE_DIR } from "@/lib/security/files";
import { SETTINGS, type SettingView } from "./schema";

/**
 * Settings changed on the "Configurações" page live in data/settings.json and
 * win over .env.local. The file stays on this computer (mode 600) and secrets
 * in it are never sent to the browser.
 */
const FILE = path.join(process.cwd(), "data", "settings.json");
const KEYS = new Set(SETTINGS.map((s) => s.key));

const g = globalThis as unknown as { bydSettings?: { mtime: number; data: Record<string, string> } };

function read(): Record<string, string> {
  try {
    if (!existsSync(FILE)) return {};
    const mtime = statSync(FILE).mtimeMs;
    if (g.bydSettings?.mtime === mtime) return g.bydSettings.data;
    const raw = JSON.parse(readFileSync(FILE, "utf8")) as Record<string, unknown>;
    const data: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) if (KEYS.has(k) && typeof v === "string") data[k] = v;
    g.bydSettings = { mtime, data };
    return data;
  } catch {
    return {};
  }
}

/** A setting's value: the page's, else .env.local's, else undefined. */
export function setting(key: string): string | undefined {
  const page = read()[key];
  if (page !== undefined) return page;
  if (key === "BYD_PASSWORD" && process.env.BYD_PASSWORD_BASE64) {
    return Buffer.from(process.env.BYD_PASSWORD_BASE64.trim(), "base64").toString("utf8");
  }
  return process.env[key];
}

/** On/off settings: "1", "true", "yes", "on" are on; empty uses the default. */
export function flag(key: string): boolean {
  const def = SETTINGS.find((s) => s.key === key);
  const raw = (setting(key) ?? "").trim().toLowerCase();
  const v = raw === "" ? (def?.fallback ?? "0") : raw;
  return ["1", "true", "yes", "on"].includes(v);
}

/** A number setting, or the fallback when it is empty or invalid. */
export function numSetting(key: string, fallback: number): number {
  const raw = setting(key);
  if (raw === undefined || raw.trim() === "") return fallback;
  const n = Number(raw.replace(",", "."));
  return Number.isFinite(n) ? n : fallback;
}

export function settingsView(): SettingView[] {
  const page = read();
  return SETTINGS.map((def) => {
    const fromPage = page[def.key] !== undefined;
    const raw = fromPage ? page[def.key] : setting(def.key);
    const source = fromPage ? "page" : raw !== undefined && raw !== "" ? "env" : "default";
    if (def.kind === "secret") return { key: def.key, value: "", source, isSet: !!raw };
    const value = def.kind === "toggle" ? (flag(def.key) ? "1" : "0") : (raw ?? def.fallback);
    return { key: def.key, value, source };
  });
}

/** The page's own values (with secrets), to roll back a failed change. */
export function pageValues(): Record<string, string> {
  return { ...read() };
}

export function replacePageValues(data: Record<string, string>): void {
  write(data);
}

function write(data: Record<string, string>): void {
  mkdirSync(path.dirname(FILE), PRIVATE_DIR);
  const tmp = `${FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  renameSync(tmp, FILE);
  try {
    chmodSync(FILE, 0o600);
  } catch {}
  g.bydSettings = undefined;
}

/** Apply changes: a string sets the value, null goes back to .env.local / the default. */
export function saveSettings(changes: Record<string, string | null>): string[] {
  const data = { ...read() };
  const changed: string[] = [];
  for (const [k, v] of Object.entries(changes)) {
    if (!KEYS.has(k)) continue;
    if (v === null) {
      if (k in data) changed.push(k);
      delete data[k];
    } else if (data[k] !== v && setting(k) !== v) {
      data[k] = v;
      changed.push(k);
    } else {
      data[k] = v;
    }
  }
  write(data);
  return changed;
}
