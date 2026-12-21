import "server-only";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { BydApiError, BydClient } from "./client";
import { isDemoMode, loadConfig } from "./config";
import { numSetting } from "@/lib/settings/store";
import { demoOverview, demoVehicles } from "./mock";
import { appendSnapshot, snapshotFrom } from "@/lib/history/store";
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
  // No copy yet: at least the cars this dashboard has history for.
  const dir = path.join(process.cwd(), "data", "history");
  if (!existsSync(dir)) return null;
  const vins = readdirSync(dir)
    .filter((f) => f.endsWith(".jsonl") && f !== "events.jsonl")
    .map((f) => ({ vin: f.slice(0, -6) }) as Json);
  return vins.length ? vins : null;
}

export async function listVehicles(force = false): Promise<{ demo: boolean; vehicles: Json[] }> {
  if (isDemoMode()) return { demo: true, vehicles: demoVehicles() };
  const cached = globalForByd.bydVehicles;
  if (!force && cached && Date.now() - cached.at < 3600_000) return { demo: false, vehicles: cached.data };
  const vehicles = await client().getVehicles();
  globalForByd.bydVehicles = { at: Date.now(), data: vehicles };
  try {
    mkdirSync(path.dirname(VEHICLES_FILE), { recursive: true });
    writeFileSync(VEHICLES_FILE, JSON.stringify(vehicles), { mode: 0o600 });
  } catch {}
  return { demo: false, vehicles };
}

/**
 * Like listVehicles, but when BYD cannot be reached it answers with the last
 * known list (offline: true) so pages that read local data still open.
 */
export async function listVehiclesOrSaved(force = false): Promise<{ demo: boolean; vehicles: Json[]; offline?: boolean; warning?: string }> {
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
    settle(errors, "maintenance", () => c.getMaintenance(vin)),
    settle(errors, "notifications", () => c.getNotifications(1)),
  ]);
  const snap = snapshotFrom(realtime, "manual", { charging, gps });
  if (snap) appendSnapshot(vin, snap);
  return { demo: false, vin, vehicle, realtime, gps, energy, charging, maintenance, notifications, errors, fetchedAt: Date.now() };
}

/** The last overview this server holds, without contacting BYD (null when there is none). */
export function peekOverview(vin: string): (VehicleOverview & { cached: boolean }) | null {
  if (isDemoMode()) return { ...demoOverview(vin), cached: true };
  const hit = cache.get(vin);
  return hit ? { ...hit.data, cached: true } : null;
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
  const data = await pending;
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
