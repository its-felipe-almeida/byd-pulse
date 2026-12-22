import "server-only";
import { existsSync, readFileSync, rmSync, statSync } from "node:fs";
import { BydApiError, BydClient } from "./client";
import { isDemoMode, loadConfig } from "./config";
import { currentUser } from "@/lib/auth/session";
import { writePrivate } from "@/lib/security/files";
import { numSetting } from "@/lib/settings/store";
import { demoOverview, demoVehicles } from "./mock";
import { appendSnapshot, historyFile, lastSnapshot, readingsBetween, snapshotFrom } from "@/lib/history/store";
import { record } from "@/lib/live/bus";
import { prepareUserDir, userFile, userState, type UserId } from "@/lib/users/registry";
import type { Json, VehicleOverview } from "./types";

/** What this server holds for one person: BYD client, car list and readings. Never shared between people, even for the same car. */
interface AccountState {
  client?: BydClient;
  vehicles?: { at: number; data: Json[] };
  cache: Map<string, { at: number; data: VehicleOverview }>;
  inflight: Map<string, Promise<VehicleOverview>>;
  rare: Map<string, { at: number; value: unknown }>;
}
const account = (uid: UserId) => userState<AccountState>(uid, "byd", () => ({ cache: new Map(), inflight: new Map(), rare: new Map() }));

const cacheTtlMs = (uid: UserId) => numSetting(uid, "BYD_CACHE_SECONDS", 300) * 1000;

/** Forget the BYD session and cached data, e.g. after the account changed. */
export function resetByd(uid: UserId): void {
  const a = account(uid);
  a.client = undefined;
  a.vehicles = undefined;
  a.cache.clear();
}

/** Drop cached readings so the next request asks the car again. */
export function clearCache(uid: UserId): number {
  const a = account(uid);
  const n = a.cache.size;
  a.cache.clear();
  a.vehicles = undefined;
  return n;
}

export function getClient(uid: UserId): BydClient {
  return (account(uid).client ??= new BydClient(loadConfig(uid)));
}

export function errorMessage(err: unknown): string {
  if (err instanceof BydApiError) return err.message;
  if (err instanceof Error) {
    const cause = (err as Error & { cause?: { message?: string; code?: string } }).cause;
    const detail = cause?.code ?? cause?.message;
    return detail ? `${err.message}: ${detail} (não foi possível falar com o servidor da BYD)` : err.message;
  }
  return String(err);
}

const vehiclesFile = (uid: UserId) => userFile(uid, "vehicles.json");

/** The account's cars as last seen, kept on disk so pages work while BYD is unreachable. */
function savedVehicles(uid: UserId): Json[] | null {
  try {
    if (existsSync(/*turbopackIgnore: true*/ vehiclesFile(uid))) return JSON.parse(readFileSync(/*turbopackIgnore: true*/ vehiclesFile(uid), "utf8")) as Json[];
  } catch {}
  return null;
}

/** Whether this person's BYD account has this car. */
export async function ownsVehicle(uid: UserId, vin: string): Promise<boolean> {
  if (!/^[A-Za-z0-9-]{1,40}$/.test(vin)) return false;
  const has = (list: Json[] | null | undefined) => !!list?.some((v) => v.vin === vin);
  if (isDemoMode(uid)) return has(demoVehicles());
  if (has(account(uid).vehicles?.data) || has(savedVehicles(uid))) return true;
  return has((await listVehiclesOrSaved(uid).catch(() => null))?.vehicles);
}

/** The answer to a request without a valid session. */
export function signedOut(): Response {
  return Response.json({ error: "Sessão terminada. Entra de novo.", login: true }, { status: 401 });
}

/**
 * Who is asking and for which car: the person comes only from the session
 * cookie, and the car must be on their own account. Otherwise, the answer to give.
 */
export async function vehicleParam(params: Promise<{ vin: string }>): Promise<{ uid: UserId; vin: string } | { denied: Response }> {
  const user = await currentUser();
  if (!user) return { denied: signedOut() };
  let vin = "";
  try {
    vin = decodeURIComponent((await params).vin);
  } catch {
    // Badly encoded: no such car.
  }
  if (await ownsVehicle(user.id, vin)) return { uid: user.id, vin };
  return { denied: Response.json({ error: "Veículo não encontrado nesta conta" }, { status: 404 }) };
}

/** Delete what is kept about a person's BYD account on this computer, besides the history. */
export function forgetAccountData(uid: UserId): void {
  resetByd(uid);
  rmSync(/*turbopackIgnore: true*/ vehiclesFile(uid), { force: true });
  rmSync(/*turbopackIgnore: true*/ userFile(uid, "byd-session"), { force: true });
}

export async function listVehicles(uid: UserId, force = false): Promise<{ demo: boolean; vehicles: Json[] }> {
  if (isDemoMode(uid)) return { demo: true, vehicles: demoVehicles() };
  const cached = account(uid).vehicles;
  if (!force && cached && Date.now() - cached.at < 3600_000) return { demo: false, vehicles: cached.data };
  const vehicles = await getClient(uid).getVehicles();
  keepVehicles(uid, vehicles);
  return { demo: false, vehicles };
}

export function keepVehicles(uid: UserId, vehicles: Json[]): void {
  account(uid).vehicles = { at: Date.now(), data: vehicles };
  try {
    prepareUserDir(uid);
    writePrivate(vehiclesFile(uid), JSON.stringify(vehicles));
  } catch {}
}

/**
 * Like listVehicles, but when BYD cannot be reached it answers with the last
 * known list (offline: true) so pages that read local data still open.
 */
export async function listVehiclesOrSaved(uid: UserId, force = false): Promise<{ demo: boolean; vehicles: Json[]; offline?: boolean; warning?: string }> {
  // Without a BYD session, a list request (Histórico, its 60 s refresh, the
  // page opening) never logs in by itself: the saved list is enough. Only
  // reading the car (refresh=1 / Atualizar) or the login page logs in.
  if (!force && !account(uid).vehicles && !getClient(uid).hasSession()) {
    const saved = savedVehicles(uid);
    if (saved) return { demo: false, vehicles: saved, offline: true, warning: "Sem sessão na BYD neste momento: a lista de carros vem da cópia guardada." };
  }
  try {
    return await listVehicles(uid, force);
  } catch (err) {
    const saved = savedVehicles(uid);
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
async function rarely<T>(uid: UserId, vin: string, what: string, fn: () => Promise<T | null>): Promise<T | null> {
  const { rare } = account(uid);
  const key = `${vin}:${what}`;
  const hit = rare.get(key);
  if (hit && Date.now() - hit.at < RARE_MS) return hit.value as T | null;
  const value = await fn();
  if (value !== null) rare.set(key, { at: Date.now(), value });
  return value;
}

async function fetchOverview(uid: UserId, vin: string): Promise<VehicleOverview> {
  const { vehicles } = await listVehicles(uid);
  const vehicle = vehicles.find((v) => v.vin === vin);
  if (!vehicle) throw new Error(`Veículo ${vin} não encontrado nesta conta`);
  const energyType = Number(vehicle.energyType ?? 0);
  const powerType = energyType >= 0 ? energyType : 0;
  const modelName = String(vehicle.outModelType || vehicle.modelName || "") || undefined;
  const c = getClient(uid);
  const errors: Record<string, string> = {};
  // Realtime and GPS wake the car: run them together, the rest in parallel too.
  const [realtime, gps, energy, charging, maintenance, notifications] = await Promise.all([
    settle(errors, "realtime", () => c.getRealtime(vin, powerType)),
    settle(errors, "gps", () => c.getGps(vin)),
    settle(errors, "energy", () => c.getEnergyConsumption(vin, powerType, modelName)),
    settle(errors, "charging", () => c.getChargingHome(vin)),
    rarely(uid, vin, "maintenance", () => settle(errors, "maintenance", () => c.getMaintenance(vin))),
    rarely(uid, vin, "notifications", () => settle(errors, "notifications", () => c.getNotifications(1))),
  ]);
  const snap = snapshotFrom(realtime, "manual", { charging, gps });
  if (snap) appendSnapshot(uid, vin, snap);
  return { demo: false, vin, vehicle, realtime, gps, energy, charging, maintenance, notifications, errors, fetchedAt: Date.now() };
}

/** The last overview this server holds, without contacting BYD (null when there is none). */
export function peekOverview(uid: UserId, vin: string): (VehicleOverview & { cached: boolean }) | null {
  if (isDemoMode(uid)) return { ...demoOverview(vin), cached: true };
  const hit = account(uid).cache.get(vin);
  if (hit) return { ...hit.data, cached: true, readAt: hit.at };
  return savedOverview(uid, vin);
}

/**
 * The last reading saved in the history, as an overview: what a page shows
 * after a restart or a new login, before (or instead of) asking the car.
 */
function savedOverview(uid: UserId, vin: string): (VehicleOverview & { cached: boolean }) | null {
  const last = lastSnapshot(uid, vin);
  if (!last) return null;
  const withRaw = readingsBetween(uid, vin, last.t, last.t).reverse().find((s) => s.raw?.realtime);
  if (!withRaw?.raw) return null;
  const vehicle = (account(uid).vehicles?.data ?? savedVehicles(uid) ?? []).find((v) => v.vin === vin) ?? { vin };
  let readAt = withRaw.t;
  try {
    readAt = statSync(/*turbopackIgnore: true*/ historyFile(uid, vin)).mtimeMs;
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
export function mergeLive(uid: UserId, vin: string, patch: { realtime?: Json; charging?: Json }, at: number): void {
  const hit = account(uid).cache.get(vin);
  if (!hit) return;
  const clean = (o: Json | undefined) => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v !== null && v !== undefined && v !== ""));
  const data = { ...hit.data, liveAt: at };
  if (patch.realtime) data.realtime = { ...(data.realtime ?? {}), ...clean(patch.realtime) };
  if (patch.charging) data.charging = { ...(data.charging ?? {}), ...clean(patch.charging) };
  account(uid).cache.set(vin, { at: hit.at, data });
}

export async function getOverview(uid: UserId, vin: string, force = false): Promise<VehicleOverview & { cached: boolean }> {
  if (isDemoMode(uid)) return { ...demoOverview(vin), cached: false };
  const hit = account(uid).cache.get(vin);
  if (!force && hit && Date.now() - hit.at < cacheTtlMs(uid)) return { ...hit.data, cached: true };
  const { cache, inflight } = account(uid);
  let pending = inflight.get(vin);
  if (!pending) {
    pending = fetchOverview(uid, vin).finally(() => inflight.delete(vin));
    inflight.set(vin, pending);
  }
  const data = { ...(await pending), readAt: Date.now() };
  cache.set(vin, { at: Date.now(), data });
  record(uid, {
    vin,
    source: "refresh",
    event: "refresh",
    summary: `Leitura completa do carro${Object.keys(data.errors).length ? ` (com falhas: ${Object.keys(data.errors).join(", ")})` : ""}`,
    level: Object.keys(data.errors).length ? "warning" : "info",
    patch: { realtime: data.realtime ?? undefined, charging: data.charging ?? undefined },
  });
  return { ...data, cached: false };
}
