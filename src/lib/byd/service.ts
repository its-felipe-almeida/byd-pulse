import "server-only";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { BydApiError, BydClient } from "./client";
import { isDemoMode, loadConfig } from "./config";
import { PRIVATE_DIR, PRIVATE_FILE } from "@/lib/security/files";
import { numSetting } from "@/lib/settings/store";
import { demoOverview, demoVehicles } from "./mock";
import { appendSnapshot, lastSnapshot, readingsBetween, snapshotFrom } from "@/lib/history/store";
import { record } from "@/lib/live/bus";
import type { Json, VehicleOverview } from "./types";

/** One client (and BYD session) per server process. */
const globalForByd = globalThis as unknown as {
  bydClient?: BydClient;
  bydCache?: Map<string, { at: number; data: VehicleOverview }>;
  bydVehicles?: { at: number; data: Json[] };
  bydInflight?: Map<string, Promise<VehicleOverview>>;
};

const cacheTtlMs = () => numSetting("BYD_CACHE_SECONDS", 300) * 1000;

/** Forget the BYD session and cached data, e.g. after the account changed. */
export function resetByd(): void {
  globalForByd.bydClient = undefined;
  globalForByd.bydVehicles = undefined;
  cache.clear();
}

/** Drop cached readings so the next request asks the car again. */
export function clearCache(): number {
  const n = cache.size;
  cache.clear();
  globalForByd.bydVehicles = undefined;
  return n;
}

export function getClient(): BydClient {
  return client();
}

function client(): BydClient {
  globalForByd.bydClient ??= new BydClient(loadConfig());
  return globalForByd.bydClient;
}

const cache = (globalForByd.bydCache ??= new Map());
const inflight = (globalForByd.bydInflight ??= new Map());

export function errorMessage(err: unknown): string {
  if (err instanceof BydApiError) return err.message;
  if (err instanceof Error) {
    const cause = (err as Error & { cause?: { message?: string; code?: string } }).cause;
    const detail = cause?.code ?? cause?.message;
    return detail ? `${err.message}: ${detail} (não foi possível falar com o servidor da BYD)` : err.message;
  }
  return String(err);
}

const VEHICLES_FILE = path.join(process.cwd(), "data", "vehicles.json");

/** The account's cars as last seen, kept on disk so pages work while BYD is unreachable. */
function savedVehicles(): Json[] | null {
  try {
    if (existsSync(VEHICLES_FILE)) return JSON.parse(readFileSync(/*turbopackIgnore: true*/ VEHICLES_FILE, "utf8")) as Json[];
  } catch {}
  return null;
}

/**
 * Whether the signed-in account has this car. The history on disk can hold
 * cars of an account used before, and those must not open for another one.
 */
export async function ownsVehicle(vin: string): Promise<boolean> {
  if (!/^[A-Za-z0-9-]{1,40}$/.test(vin)) return false;
  const has = (list: Json[] | null | undefined) => !!list?.some((v) => v.vin === vin);
  if (isDemoMode()) return has(demoVehicles());
  if (has(globalForByd.bydVehicles?.data) || has(savedVehicles())) return true;
  return has((await listVehiclesOrSaved().catch(() => null))?.vehicles);
}

/** The [vin] of a route, or the 404 to answer with. */
export async function vehicleParam(params: Promise<{ vin: string }>): Promise<{ vin: string } | { denied: Response }> {
  let vin = "";
  try {
    vin = decodeURIComponent((await params).vin);
  } catch {
    // Badly encoded: no such car.
  }
  if (await ownsVehicle(vin)) return { vin };
  return { denied: Response.json({ error: "Veículo não encontrado nesta conta" }, { status: 404 }) };
}

/** Delete what is kept about the account on this computer, besides the history. */
export function forgetAccountData(): void {
  resetByd();
  rmSync(VEHICLES_FILE, { force: true });
  rmSync(path.join(process.cwd(), "data", "byd-session.json"), { force: true });
}

export async function listVehicles(force = false): Promise<{ demo: boolean; vehicles: Json[] }> {
  if (isDemoMode()) return { demo: true, vehicles: demoVehicles() };
  const cached = globalForByd.bydVehicles;
  if (!force && cached && Date.now() - cached.at < 3600_000) return { demo: false, vehicles: cached.data };
  const vehicles = await client().getVehicles();
  globalForByd.bydVehicles = { at: Date.now(), data: vehicles };
  try {
    mkdirSync(path.dirname(VEHICLES_FILE), PRIVATE_DIR);
    writeFileSync(VEHICLES_FILE, JSON.stringify(vehicles), PRIVATE_FILE);
  } catch {}
  return { demo: false, vehicles };
}

/**
 * Like listVehicles, but when BYD cannot be reached it answers with the last
 * known list (offline: true) so pages that read local data still open.
 */
export async function listVehiclesOrSaved(force = false): Promise<{ demo: boolean; vehicles: Json[]; offline?: boolean; warning?: string }> {
  // Without a BYD session, a list request (Histórico, its 60 s refresh, the
  // page opening) never logs in by itself: the saved list is enough. Only
  // reading the car (refresh=1 / Atualizar) or the login page logs in.
  if (!force && !globalForByd.bydVehicles && !client().hasSession()) {
    const saved = savedVehicles();
    if (saved) return { demo: false, vehicles: saved, offline: true, warning: "Sem sessão na BYD neste momento: a lista de carros vem da cópia guardada." };
  }
  try {
    return await listVehicles(force);
  } catch (err) {
    const saved = savedVehicles();
    if (!saved) throw err;
    return { demo: false, vehicles: saved, offline: true, warning: errorMessage(err) };
  }
}

async function settle<T>(errors: Record<string, string>, key: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (err) {
    errors[key] = errorMessage(err);
    return null;
  }
}

/** Maintenance and messages barely change: ask BYD for them at most every 6 hours. */
const RARE_MS = 6 * 3600_000;
const rare = new Map<string, { at: number; value: unknown }>();
async function rarely<T>(vin: string, what: string, fn: () => Promise<T | null>): Promise<T | null> {
  const key = `${vin}:${what}`;
  const hit = rare.get(key);
  if (hit && Date.now() - hit.at < RARE_MS) return hit.value as T | null;
  const value = await fn();
  if (value !== null) rare.set(key, { at: Date.now(), value });
  return value;
}

async function fetchOverview(vin: string): Promise<VehicleOverview> {
  const { vehicles } = await listVehicles();
  const vehicle = vehicles.find((v) => v.vin === vin);
  if (!vehicle) throw new Error(`Veículo ${vin} não encontrado nesta conta`);
  const energyType = Number(vehicle.energyType ?? 0);
  const powerType = energyType >= 0 ? energyType : 0;
  const modelName = String(vehicle.outModelType || vehicle.modelName || "") || undefined;
  const c = client();
  const errors: Record<string, string> = {};
  // Realtime and GPS wake the car: run them together, the rest in parallel too.
  const [realtime, gps, energy, charging, maintenance, notifications] = await Promise.all([
    settle(errors, "realtime", () => c.getRealtime(vin, powerType)),
    settle(errors, "gps", () => c.getGps(vin)),
    settle(errors, "energy", () => c.getEnergyConsumption(vin, powerType, modelName)),
    settle(errors, "charging", () => c.getChargingHome(vin)),
    rarely(vin, "maintenance", () => settle(errors, "maintenance", () => c.getMaintenance(vin))),
    rarely(vin, "notifications", () => settle(errors, "notifications", () => c.getNotifications(1))),
  ]);
  const snap = snapshotFrom(realtime, "manual", { charging, gps });
  if (snap) appendSnapshot(vin, snap);
  return { demo: false, vin, vehicle, realtime, gps, energy, charging, maintenance, notifications, errors, fetchedAt: Date.now() };
}

/** The last overview this server holds, without contacting BYD (null when there is none). */
export function peekOverview(vin: string): (VehicleOverview & { cached: boolean }) | null {
  if (isDemoMode()) return { ...demoOverview(vin), cached: true };
  const hit = cache.get(vin);
  if (hit) return { ...hit.data, cached: true, readAt: hit.at };
  return savedOverview(vin);
}

/**
 * The last reading saved in the history, as an overview: what a page shows
 * after a restart or a new login, before (or instead of) asking the car.
 */
function savedOverview(vin: string): (VehicleOverview & { cached: boolean }) | null {
  const last = lastSnapshot(vin);
  if (!last) return null;
  const withRaw = readingsBetween(vin, last.t, last.t).reverse().find((s) => s.raw?.realtime);
  if (!withRaw?.raw) return null;
  const vehicle = (globalForByd.bydVehicles?.data ?? savedVehicles() ?? []).find((v) => v.vin === vin) ?? { vin };
  let readAt = withRaw.t;
  try {
    readAt = statSync(path.join(process.cwd(), "data", "history", `${vin}.jsonl`)).mtimeMs;
  } catch {}
  return {
    demo: false,
    vin,
    vehicle,
    realtime: withRaw.raw.realtime ?? null,
    gps: withRaw.raw.gps ?? null,
    energy: null,
    charging: withRaw.raw.charging ?? null,
    maintenance: null,
    notifications: null,
    errors: {},
    fetchedAt: withRaw.t,
    cached: true,
    saved: true,
    readAt,
  };
}

/**
 * Merge fields a BYD push delivered into the cached overview, so a page opened
 * (or polled) later sees them too. Only fields with a real value replace old ones.
 */
export function mergeLive(vin: string, patch: { realtime?: Json; charging?: Json }, at: number): void {
  const hit = cache.get(vin);
  if (!hit) return;
  const clean = (o: Json | undefined) => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v !== null && v !== undefined && v !== ""));
  const data = { ...hit.data, liveAt: at };
  if (patch.realtime) data.realtime = { ...(data.realtime ?? {}), ...clean(patch.realtime) };
  if (patch.charging) data.charging = { ...(data.charging ?? {}), ...clean(patch.charging) };
  cache.set(vin, { at: hit.at, data });
}

export async function getOverview(vin: string, force = false): Promise<VehicleOverview & { cached: boolean }> {
  if (isDemoMode()) return { ...demoOverview(vin), cached: false };
  const hit = cache.get(vin);
  if (!force && hit && Date.now() - hit.at < cacheTtlMs()) return { ...hit.data, cached: true };
  let pending = inflight.get(vin);
  if (!pending) {
    pending = fetchOverview(vin).finally(() => inflight.delete(vin));
    inflight.set(vin, pending);
  }
  const data = { ...(await pending), readAt: Date.now() };
  cache.set(vin, { at: Date.now(), data });
  record({
    vin,
    source: "refresh",
    event: "refresh",
    summary: `Leitura completa do carro${Object.keys(data.errors).length ? ` (com falhas: ${Object.keys(data.errors).join(", ")})` : ""}`,
    level: Object.keys(data.errors).length ? "warning" : "info",
    patch: { realtime: data.realtime ?? undefined, charging: data.charging ?? undefined },
  });
  return { ...data, cached: false };
}
