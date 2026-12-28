import "server-only";
import { existsSync, readFileSync, statSync } from "node:fs";
import { CLOUD } from "@/lib/cloud/queue";
import { BydClient } from "./client";
import { UNEXPECTED, UNREACHABLE, plainError } from "./plain-error";
import { loadConfig } from "./config";
import { currentUser } from "@/lib/auth/session";
import { removePrivate, writePrivate } from "@/lib/security/files";
import { numSetting } from "@/lib/settings/store";
import { appendSnapshot, historyFile, lastSnapshot, readingsBetween, snapshotFrom } from "@/lib/history/store";
import { record } from "@/lib/live/bus";
import { isAdmin, prepareUserDir, userFile, userState, type UserId } from "@/lib/users/registry";
import type { Json, VehicleOverview } from "./types";
import { pair } from "@/lib/i18n/lang";
import { Failure, failureText, messageOf, type Message, type Said } from "@/lib/i18n/message";

/** What this server holds for one person: BYD client, car list and readings. Never shared between people, even for the same car. */
interface AccountState {
  client?: BydClient;
  vehicles?: { at: number; data: Json[] };
  cache: Map<string, { at: number; data: VehicleOverview }>;
  inflight: Map<string, Promise<VehicleOverview>>;
  rare: Map<string, { at: number; value: unknown }>;
}
const account = (uid: UserId) => userState<AccountState>(uid, "byd", () => ({ cache: new Map(), inflight: new Map(), rare: new Map() }));

/**
 * In the cloud the last full reading is saved too: the next request can land
 * on another server, whose memory is empty.
 */
const overviewFile = (uid: UserId, vin: string) => userFile(uid, `overview-${vin.replace(/[^A-Za-z0-9]/g, "")}.json`);

function cached(uid: UserId, vin: string): { at: number; data: VehicleOverview } | undefined {
  const a = account(uid);
  const hit = a.cache.get(vin);
  if (hit || !CLOUD) return hit;
  try {
    const file = overviewFile(uid, vin);
    if (!existsSync(/*turbopackIgnore: true*/ file)) return undefined;
    const saved = JSON.parse(readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as { at: number; rareAt?: number; data: VehicleOverview };
    a.cache.set(vin, { at: saved.at, data: saved.data });
    for (const what of ["maintenance", "notifications"] as const) {
      if (saved.data[what] && saved.rareAt) a.rare.set(`${vin}:${what}`, { at: saved.rareAt, value: saved.data[what] });
    }
    return a.cache.get(vin);
  } catch {
    return undefined;
  }
}

function keep(uid: UserId, vin: string, at: number, data: VehicleOverview): void {
  account(uid).cache.set(vin, { at, data });
  if (!CLOUD) return;
  try {
    prepareUserDir(uid);
    writePrivate(overviewFile(uid, vin), JSON.stringify({ at, rareAt: account(uid).rare.get(`${vin}:maintenance`)?.at, data }));
  } catch {
    // The person was removed meanwhile.
  }
}

/** In the cloud, the files a cleared cache leaves behind. */
function dropOverviews(uid: UserId): void {
  if (CLOUD) for (const v of savedVehicles(uid) ?? []) removePrivate(overviewFile(uid, String(v.vin)));
}

const cacheTtlMs = (uid: UserId) => numSetting(uid, "BYD_CACHE_SECONDS", 300) * 1000;

/** Forget the BYD session and cached data, e.g. after the account changed. */
export function resetByd(uid: UserId): void {
  const a = account(uid);
  a.client = undefined;
  a.vehicles = undefined;
  a.cache.clear();
  dropOverviews(uid);
}

/** Drop cached readings so the next request asks the car again. */
export function clearCache(uid: UserId): number {
  const a = account(uid);
  const n = a.cache.size;
  a.cache.clear();
  dropOverviews(uid);
  a.vehicles = undefined;
  return n;
}

export function getClient(uid: UserId): BydClient {
  return (account(uid).client ??= new BydClient(loadConfig(uid)));
}

/** Any error of a reading as a message. One that nobody wrote for people to read has a plain version for whoever doesn't run the dashboard. */
export function errorMessage(err: unknown): Message {
  const known = failureText(err);
  if (known) return known;
  const raw = messageOf(err);
  const cause = err instanceof Error ? (err as Error & { cause?: { message?: string; code?: string } }).cause : undefined;
  const detail = cause?.code ?? cause?.message;
  if (!detail) return { ...raw, plain: UNEXPECTED };
  return {
    ...pair(`${raw.en}: ${detail} (BYD's server couldn't be reached)`, `${raw.pt}: ${detail} (não foi possível falar com o servidor da BYD)`),
    plain: UNREACHABLE,
  };
}

/** The error as sent to a page: with BYD's codes only for the administrator. */
export const shownError = (admin: boolean, err: unknown): Said => (admin ? errorMessage(err) : plainError(errorMessage(err)));

/** The answer to anybody else who asks for what is only the administrator's. */
export const adminOnly = () => Response.json({ error: pair("Only the dashboard's administrator has access to this.", "Só o administrador do painel tem acesso a isto.") }, { status: 403 });

const vehiclesFile = (uid: UserId) => userFile(uid, "vehicles.json");

/** The account's cars as last seen, kept on disk so pages work while BYD is unreachable. */
export function savedVehicles(uid: UserId): Json[] | null {
  try {
    if (existsSync(/*turbopackIgnore: true*/ vehiclesFile(uid))) return JSON.parse(readFileSync(/*turbopackIgnore: true*/ vehiclesFile(uid), "utf8")) as Json[];
  } catch {}
  return null;
}

/** Whether this person's BYD account has this car. */
export async function ownsVehicle(uid: UserId, vin: string): Promise<boolean> {
  if (!/^[A-Za-z0-9-]{1,40}$/.test(vin)) return false;
  const has = (list: Json[] | null | undefined) => !!list?.some((v) => v.vin === vin);
  if (has(account(uid).vehicles?.data) || has(savedVehicles(uid))) return true;
  return has((await listVehiclesOrSaved(uid).catch(() => null))?.vehicles);
}

/** The answer to a request without a valid session. */
export function signedOut(): Response {
  return Response.json({ error: pair("Your session has ended. Sign in again.", "Sessão terminada. Entra de novo."), login: true }, { status: 401 });
}

/**
 * Who is asking and for which car: the person comes only from the session
 * cookie, and the car must be on their own account. Otherwise, the answer to give.
 */
export async function vehicleParam(params: Promise<{ vin: string }>): Promise<{ uid: UserId; vin: string; admin: boolean } | { denied: Response }> {
  const user = await currentUser();
  if (!user) return { denied: signedOut() };
  let vin = "";
  try {
    vin = decodeURIComponent((await params).vin);
  } catch {
    // Badly encoded: no such car.
  }
  if (await ownsVehicle(user.id, vin)) return { uid: user.id, vin, admin: isAdmin(user) };
  return { denied: Response.json({ error: pair("Vehicle not found in this account", "Veículo não encontrado nesta conta") }, { status: 404 }) };
}

/** Delete what is kept about a person's BYD account on this computer, besides the history. */
export function forgetAccountData(uid: UserId): void {
  resetByd(uid);
  removePrivate(vehiclesFile(uid));
  removePrivate(userFile(uid, "byd-session"));
}

export async function listVehicles(uid: UserId, force = false): Promise<{ vehicles: Json[] }> {
  const known = account(uid).vehicles;
  if (!force && known && Date.now() - known.at < 3600_000) return { vehicles: known.data };
  if (CLOUD && !force && !known) {
    // A new server starts without the list; the saved one is at most a day old.
    const saved = savedVehicles(uid);
    if (saved && Date.now() - statSync(/*turbopackIgnore: true*/ vehiclesFile(uid)).mtimeMs < 24 * 3600_000) return { vehicles: saved };
  }
  const vehicles = await getClient(uid).getVehicles();
  keepVehicles(uid, vehicles);
  return { vehicles };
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
export async function listVehiclesOrSaved(uid: UserId, force = false): Promise<{ vehicles: Json[]; offline?: boolean; warning?: Said }> {
  // Without a BYD session, a list request (History, its 60 s refresh, the
  // page opening) never logs in by itself: the saved list is enough. Only
  // reading the car (refresh=1 / Refresh) or the login page logs in.
  // In the cloud only the reader of the car talks to BYD (cloud/car.ts), so the saved list is always the answer.
  if (CLOUD && !force) {
    const saved = savedVehicles(uid);
    if (saved) return { vehicles: saved };
  }
  if (!force && !account(uid).vehicles && !getClient(uid).hasSession()) {
    const saved = savedVehicles(uid);
    if (saved) return { vehicles: saved, offline: true, warning: pair("No BYD session right now: the list of cars comes from the saved copy.", "Sem sessão na BYD neste momento: a lista de carros vem da cópia guardada.") };
  }
  try {
    return await listVehicles(uid, force);
  } catch (err) {
    const saved = savedVehicles(uid);
    if (!saved) throw err;
    return { vehicles: saved, offline: true, warning: errorMessage(err) };
  }
}

async function settle<T>(errors: Record<string, Said>, key: string, fn: () => Promise<T>): Promise<T | null> {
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
  if (!vehicle) throw new Failure({ ...pair(`Vehicle ${vin} not found in this account`, `Veículo ${vin} não encontrado nesta conta`), plain: UNEXPECTED });
  const energyType = Number(vehicle.energyType ?? 0);
  const powerType = energyType >= 0 ? energyType : 0;
  const modelName = String(vehicle.outModelType || vehicle.modelName || "") || undefined;
  const c = getClient(uid);
  const errors: Record<string, Said> = {};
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
  return { vin, vehicle, realtime, gps, energy, charging, maintenance, notifications, errors, fetchedAt: Date.now() };
}

/** The last overview this server holds, without contacting BYD (null when there is none). */
export function peekOverview(uid: UserId, vin: string): (VehicleOverview & { cached: boolean }) | null {
  const hit = cached(uid, vin);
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
  const hit = cached(uid, vin);
  if (!hit) return;
  const clean = (o: Json | undefined) => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v !== null && v !== undefined && v !== ""));
  const data = { ...hit.data, liveAt: at };
  if (patch.realtime) data.realtime = { ...(data.realtime ?? {}), ...clean(patch.realtime) };
  if (patch.charging) data.charging = { ...(data.charging ?? {}), ...clean(patch.charging) };
  keep(uid, vin, hit.at, data);
}

export async function getOverview(uid: UserId, vin: string, force = false): Promise<VehicleOverview & { cached: boolean }> {
  const hit = cached(uid, vin);
  if (!force && hit && Date.now() - hit.at < cacheTtlMs(uid)) return { ...hit.data, cached: true };
  const { inflight } = account(uid);
  let pending = inflight.get(vin);
  if (!pending) {
    pending = fetchOverview(uid, vin).finally(() => inflight.delete(vin));
    inflight.set(vin, pending);
  }
  const data = { ...(await pending), readAt: Date.now() };
  keep(uid, vin, Date.now(), data);
  const failed = Object.keys(data.errors);
  record(uid, {
    vin,
    source: "refresh",
    event: "refresh",
    summary: failed.length
      ? {
          ...pair(`Full reading of the car (with failures: ${failed.join(", ")})`, `Leitura completa do carro (com falhas: ${failed.join(", ")})`),
          plain: pair("Incomplete reading of the car", "Leitura do carro incompleta"),
        }
      : pair("Full reading of the car", "Leitura completa do carro"),
    level: failed.length ? "warning" : "info",
    patch: { realtime: data.realtime ?? undefined, charging: data.charging ?? undefined },
  });
  return { ...data, cached: false };
}
