import "server-only";
import mqtt, { type MqttClient } from "mqtt";
import { aesDecryptUtf8 } from "@/lib/byd/crypto";
import { getClient, listVehicles, errorMessage, mergeLive } from "@/lib/byd/service";
import { autoLoginAllowed, loginBlockedUntil, type BydClient } from "@/lib/byd/client";
import { record } from "@/lib/live/bus";
import { hasAccount } from "@/lib/byd/config";
import { flag, numSetting, travelMode } from "@/lib/settings/store";
import type { Json } from "@/lib/byd/types";
import { CLOUD } from "@/lib/cloud/queue";
import { cloudStatus, requestPoll, savedParkFix } from "@/lib/cloud/status";
import { appendSnapshot as storeSnapshot, lastSnapshot, readSnapshots, snapshotFrom } from "./store";
import { fixFromGps, type GpsFix } from "./analytics";
import { MEMBER_MIN_POLL } from "@/lib/users/limits";
import { getUser, registry, userState, type UserId } from "@/lib/users/registry";
import type { NextReading, Snapshot } from "./types";
import { pair } from "@/lib/i18n/lang";
import { Failure, wrap, type Said } from "@/lib/i18n/message";

/** Store a reading and tell open pages when the history changed. */
function appendSnapshot(uid: UserId, vin: string, snap: Snapshot): void {
  if (storeSnapshot(uid, vin, snap)) record(uid, { vin, source: "system", event: "history", summary: pair("New reading saved to the history", "Nova leitura gravada no histórico") });
}

/** Log an event, push its fields to open pages and into the server's cached overview. */
function live(uid: UserId, vin: string, source: "mqtt" | "poll", event: string, patch: { realtime?: Json; charging?: Json } | undefined, raw: unknown): void {
  if (patch && (patch.realtime || patch.charging)) mergeLive(uid, vin, patch, Date.now());
  record(uid, { vin, source, event, patch, raw });
}

/**
 * Background collector. The BYD cloud keeps no history of charges or trips,
 * so this process records the car's state over time:
 *  - MQTT: the BYD push channel delivers updates without waking the car.
 *  - Polling: every BYD_POLL_MINUTES (default 30) it asks the car for fresh
 *    data, every 5 minutes while it is charging or moving.
 * It only runs while the Next.js server runs. Each person has their own, with
 * their own settings, BYD session and MQTT connection.
 */
export interface CollectorState {
  uid: UserId;
  running: boolean;
  mqtt: "off" | "connecting" | "connected" | "error";
  lastPoll: number | null;
  lastError: Said | null;
  pollMinutes: number;
  /** When the timer reads the car again. */
  nextAt: number | null;
  timer?: NodeJS.Timeout;
  client?: MqttClient;
  /** One pending MQTT reconnect at most, so retries never pile up. */
  mqttTimer?: NodeJS.Timeout;
  mqttFailures?: number;
}

/** Reconnect MQTT later, with growing waits: 5, 15, 30, then 60 min. */
function scheduleMqtt(state: CollectorState, minMs = 0): void {
  if (state.mqttTimer) clearTimeout(state.mqttTimer);
  const steps = [5, 15, 30, 60];
  const n = (state.mqttFailures = (state.mqttFailures ?? 0) + 1);
  const wait = Math.max(minMs, steps[Math.min(n, steps.length) - 1] * 60_000);
  state.mqttTimer = setTimeout(() => {
    state.mqttTimer = undefined;
    void connectMqtt(state);
  }, wait);
}

/** Holds the running collector; replaced as a whole, so an old one notices it is no longer current. */
const slot = (uid: UserId) => userState<{ current?: CollectorState }>(uid, "collector", () => ({}));

/** No BYD session, and BYD refused the last login: nothing is read until a person signs in again or the pause ends. */
export function collectionPaused(uid: UserId): boolean {
  const c = getClient(uid);
  return !c.hasSession() && !autoLoginAllowed(c.config);
}

export function collectorStatus(uid: UserId): Pick<CollectorState, "running" | "mqtt" | "lastPoll" | "lastError" | "pollMinutes"> & { next: NextReading } {
  if (CLOUD) return cloudStatus(uid, pollMinutes(uid), shouldCollect(uid), collectionPaused(uid), travelMode(uid));
  const s = slot(uid).current;
  if (travelMode(uid)) return { running: false, mqtt: s?.mqtt ?? "off", lastPoll: s?.lastPoll ?? null, lastError: s?.lastError ?? null, pollMinutes: pollMinutes(uid), next: { state: "travel", at: null } };
  if (!s) return { running: false, mqtt: "off", lastPoll: null, lastError: null, pollMinutes: pollMinutes(uid), next: { state: "off", at: null } };
  const next: NextReading = !s.running || s.nextAt === null ? { state: "off", at: null } : collectionPaused(uid) ? { state: "paused", at: null } : { state: "on", at: s.nextAt };
  return { running: s.running, mqtt: s.mqtt, lastPoll: s.lastPoll, lastError: s.lastError, pollMinutes: s.pollMinutes, next };
}

export function pollMinutes(uid: UserId): number {
  const n = numSetting(uid, "BYD_POLL_MINUTES", 30);
  if (n <= 0) return n === 0 ? 0 : 30;
  // The owner answers for how much this address asks BYD: guests cannot go below a floor.
  return getUser(uid)?.role === "owner" ? n : Math.max(n, MEMBER_MIN_POLL);
}

export const ACTIVE_POLL_MS = 5 * 60_000;
const log = (...a: unknown[]) => console.log("[byd-collector]", ...a);

/** Stop polling and MQTT, e.g. before applying new settings. */
export function stopCollector(uid: UserId): void {
  const s = slot(uid).current;
  if (!s) return;
  s.running = false;
  if (s.timer) clearTimeout(s.timer);
  if (s.mqttTimer) clearTimeout(s.mqttTimer);
  s.client?.end(true);
  s.client = undefined;
  s.mqtt = "off";
}

/** Apply new settings: stop, then start again if it should run. */
export function restartCollector(uid: UserId): void {
  stopCollector(uid);
  slot(uid).current = undefined;
  if (CLOUD) requestPoll(uid); // the next cron call reads the car
  else if (shouldCollect(uid)) startCollector(uid);
  record(uid, { vin: null, source: "system", event: "settings", summary: travelMode(uid) ? pair("Settings applied: no automatic readings (Travel Mode)", "Definições aplicadas: sem leituras automáticas (Modo Viagem)") : pair("Settings applied: background recording restarted", "Definições aplicadas: recolha em segundo plano reiniciada") });
}

const alive = (state: CollectorState) => state.running && slot(state.uid).current === state;

export const shouldCollect = (uid: UserId) => flag(uid, "BYD_COLLECTOR") && hasAccount(uid);

/** One after the other, so several people do not all reach BYD in the same second after a restart. */
const STAGGER_MS = 20_000;

/** Start everybody's collector when the server starts. */
export function startCollectors(): void {
  const people = registry().users.filter((u) => shouldCollect(u.id));
  // Read every saved login pause first: a 1033 of one person holds the logins of all.
  for (const u of people) loginBlockedUntil(getClient(u.id).config);
  people.forEach((u, i) => startCollector(u.id, i * STAGGER_MS));
}

function startCollector(uid: UserId, delayMs = 0): void {
  if (slot(uid).current?.running) return;
  const state: CollectorState = { uid, running: true, mqtt: "off", lastPoll: null, lastError: null, pollMinutes: pollMinutes(uid), nextAt: null };
  slot(uid).current = state;
  const travelling = travelMode(uid);
  log(travelling ? "started in Travel Mode (the car is not read)" : `started (reads the car every ${state.pollMinutes} min, or 5 min during a charge or trip)`);
  state.mqttTimer = setTimeout(() => {
    state.mqttTimer = undefined;
    void connectMqtt(state);
  }, delayMs);
  // MQTT stays on in Travel Mode: listening never contacts the car, and Refresh often gets the position that way.
  if (state.pollMinutes > 0 && !travelling) {
    const wait = (ms: number) => {
      state.nextAt = Date.now() + ms;
      state.timer = setTimeout(tick, ms);
    };
    const tick = async () => {
      if (!alive(state)) return;
      let active = false;
      // No session and BYD refused the last login: don't ask BYD at all.
      if (collectionPaused(uid)) {
        state.lastError = pair("Recording paused: BYD refused the last login. Open the dashboard or press Refresh to try again.", "Recolha em pausa: a BYD recusou o último login. Abre o painel ou carrega em Atualizar para tentar de novo.");
        wait(60_000);
        return;
      }
      try {
        active = await pollAll(state);
      } catch (err) {
        const why = errorMessage(err);
        state.lastError = why;
        log("reading failed:", why.en);
        record(uid, { vin: null, source: "poll", event: "poll-error", summary: wrap(why, (m) => pair(`Checking the car failed: ${m.en}`, `Falha na consulta ao carro: ${m.pt}`)), level: "error" });
      }
      if (!alive(state)) return;
      wait(active ? ACTIVE_POLL_MS : state.pollMinutes * 60_000);
    };
    wait(5_000 + delayMs);
  }
}

/** GPS replies that came by MQTT, per car: the HTTP result request sometimes misses them. */
function gpsPushes(uid: UserId) {
  return userState(uid, "gpsPush", () => new Map<string, GpsFix>());
}

/** Waits up to `ms` for a GPS reply by MQTT that arrived after `since`. */
async function pushedFix(uid: UserId, vin: string, since: number, ms: number): Promise<GpsFix | null> {
  const end = Date.now() + ms;
  for (;;) {
    const f = gpsPushes(uid).get(vin);
    if (f && f.t >= since) return f;
    if (Date.now() >= end) return null;
    await new Promise((r) => setTimeout(r, 500));
  }
}

/** Asks for the position; when the reply does not come back over HTTP, uses the one BYD sends by MQTT. */
async function locate(uid: UserId, vin: string): Promise<Json | null> {
  const t0 = Date.now() - 1_000;
  const gps = await getClient(uid)
    .getGps(vin)
    .catch(() => null);
  if (fixFromGps(gps, Date.now())) return gps;
  const f = await pushedFix(uid, vin, t0, 10_000);
  return f ? { latitude: f.lat, longitude: f.lon, gpsTimeStamp: f.gpsT ?? f.t, fromPush: true } : gps;
}

/**
 * After a trip the collector makes sure it has one position taken with the car parked at the new odometer:
 * it is the end of that trip and the start of the next. If the request fails it tries again on the next
 * polls (5 min apart), at most PARK_FIX_TRIES times per stop, since each request can wake the car.
 */
const PARK_FIX_TRIES = 3;
type ParkFix = { odo: number | null; tries: number; fixedOdo: number | null };
export const parkFixes = (uid: UserId) => userState(uid, "parkFix", () => new Map<string, ParkFix>(CLOUD ? Object.entries(savedParkFix(uid) as Record<string, ParkFix>) : []));
export function parkFix(uid: UserId, vin: string) {
  const all = parkFixes(uid);
  let st = all.get(vin);
  if (!st) {
    // The last parked position on disk, so a restart does not ask again for a stop already located.
    const last = readSnapshots(uid, vin)
      .reverse()
      .find((s) => s.lat != null && (s.speed ?? 0) === 0);
    all.set(vin, (st = { odo: null, tries: 0, fixedOdo: last?.odoKm ?? null }));
  }
  return st;
}

/** In the cloud: one check of the car, by whoever holds the turn (cloud/car.ts). */
export async function pollOnce(uid: UserId): Promise<{ active: boolean }> {
  const state: CollectorState = { uid, running: true, mqtt: "off", lastPoll: null, lastError: null, pollMinutes: pollMinutes(uid), nextAt: null };
  slot(uid).current = state;
  try {
    return { active: await pollAll(state) };
  } finally {
    if (slot(uid).current === state) slot(uid).current = undefined;
  }
}

/** Poll every car once. Returns true when a car is charging or moving. */
async function pollAll(state: CollectorState): Promise<boolean> {
  const { uid } = state;
  const c = getClient(uid);
  const { vehicles } = await listVehicles(uid);
  let active = false;
  for (const v of vehicles) {
    const vin = String(v.vin ?? "");
    if (!vin) continue;
    if (travelMode(uid)) return false; // turned on while the previous car was being read
    const energyType = Math.max(0, Number(v.energyType ?? 0));
    const before = lastSnapshot(uid, vin);
    const rt = await c.getRealtime(vin, energyType);
    const charging = await c.getChargingHome(vin).catch(() => null);
    let snap = snapshotFrom(rt, "poll", { charging });
    if (!snap) continue;
    const moved = before?.odoKm != null && snap.odoKm != null && snap.odoKm > before.odoKm;
    const chargeChanged = before && before.charging !== snap.charging;
    const pf = parkFix(uid, vin);
    if (pf.odo !== snap.odoKm) Object.assign(pf, { odo: snap.odoKm, tries: 0 });
    const stopped = (snap.speed ?? 0) === 0;
    const needParkFix = stopped && snap.odoKm != null && pf.fixedOdo !== snap.odoKm && pf.tries < PARK_FIX_TRIES;
    // Location only when something happened, to avoid waking the car twice.
    if (!before || moved || chargeChanged || needParkFix) {
      const gps = await locate(uid, vin);
      snap = snapshotFrom(rt, "poll", { charging, gps }) ?? snap;
      if (snap.lat != null && stopped) pf.fixedOdo = snap.odoKm;
      else if (needParkFix) pf.tries++;
    }
    if (!alive(state)) return false; // stopped, or the person was removed, meanwhile
    appendSnapshot(uid, vin, snap);
    live(uid, vin, "poll", "poll", { realtime: rt, ...(charging ? { charging } : {}) }, { realtime: rt, charging });
    // A stop still without a parked position keeps the 5-minute pace for the few retries.
    const fixPending = stopped && snap.odoKm != null && pf.fixedOdo !== snap.odoKm && pf.tries < PARK_FIX_TRIES;
    active ||= snap.charging === true || (snap.speed ?? 0) > 0 || moved || fixPending;
  }
  state.lastPoll = Date.now();
  state.lastError = null;
  return active;
}

/**
 * Light check requested by an open page (automatic update): realtime +
 * charging only, no GPS. BYD does not push lock/door changes by itself, so this
 * is what keeps an open page current. Shared and throttled across tabs.
 */
const QUICK_MIN_MS = 25_000;

export async function quickPoll(uid: UserId, vin: string): Promise<{ skipped: boolean }> {
  if (travelMode(uid)) return { skipped: true };
  const quick = userState(uid, "quick", () => new Map<string, { at: number; pending?: Promise<void> }>());
  const q = quick.get(vin) ?? { at: 0 };
  if (q.pending) return q.pending.then(() => ({ skipped: true }));
  if (Date.now() - q.at < QUICK_MIN_MS) return { skipped: true };
  const run = (async () => {
    const c = getClient(uid);
    const { vehicles } = await listVehicles(uid);
    const v = vehicles.find((x) => x.vin === vin);
    if (!v) throw new Failure(pair(`Vehicle ${vin} not found in this account`, `Veículo ${vin} não encontrado nesta conta`));
    const energyType = Math.max(0, Number(v.energyType ?? 0));
    const rt = await c.getRealtime(vin, energyType);
    const charging = await c.getChargingHome(vin).catch(() => null);
    const snap = snapshotFrom(rt, "poll", { charging });
    if (snap) appendSnapshot(uid, vin, snap);
    if (rt && typeof rt === "object") mergeLive(uid, vin, { realtime: rt, ...(charging ? { charging } : {}) }, Date.now());
    record(uid, {
      vin,
      source: "poll",
      event: "auto",
      summary: pair("Automatic check (page open)", "Consulta automática (página aberta)"),
      patch: { realtime: rt, ...(charging ? { charging } : {}) },
      raw: { realtime: rt, charging },
    });
  })();
  quick.set(vin, { at: Date.now(), pending: run });
  try {
    await run;
  } catch (err) {
    record(uid, { vin, source: "poll", event: "poll-error", summary: wrap(errorMessage(err), (m) => pair(`The automatic check failed: ${m.en}`, `Falha na consulta automática: ${m.pt}`)), level: "error" });
    throw err;
  } finally {
    quick.set(vin, { at: Date.now() });
  }
  return { skipped: false };
}

/** How long to keep listening after the car answered: BYD's pushes can come a moment later. */
const LINGER_MS = 3_000;

/**
 * In the cloud there is no process to keep the MQTT connection open. BYD's
 * pushes are replies to our own requests, so it is open only while `fn` asks
 * the car, already subscribed before the first request. Without MQTT the
 * reading still goes on. `error` says why there was none.
 */
export async function withPushes<T>(uid: UserId, fn: () => Promise<T>): Promise<{ value: T; mqtt: "off" | "connected" | "error"; error: Said | null }> {
  if (!flag(uid, "BYD_MQTT")) return { value: await fn(), mqtt: "off", error: null };
  let client: MqttClient | undefined;
  let error: Said | null = null;
  try {
    const boot = await getClient(uid).mqttBootstrap();
    client = mqtt.connect(boot.url, { ...mqttOptions(boot), reconnectPeriod: 0, connectTimeout: 10_000 });
    const c = client;
    c.on("message", (topic, payload) => onMessage(uid, topic, payload, boot.contentKey));
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Failure(pair("no answer from the server", "sem resposta do servidor"))), 12_000);
      const fail = (err: Error) => (clearTimeout(timer), reject(err));
      c.on("error", fail);
      c.once("close", () => fail(new Failure(pair("the connection was closed", "a ligação foi fechada"))));
      c.once("connect", () => c.subscribe(boot.topic, { qos: 0 }, (err) => (err ? fail(err) : (clearTimeout(timer), resolve()))));
    });
  } catch (err) {
    const why = overMqtt(err);
    error = why;
    client?.end(true);
    client = undefined;
    record(uid, { vin: null, source: "system", event: "mqtt-error", summary: why, level: "error" });
  }
  try {
    const value = await fn();
    if (client) await new Promise((r) => setTimeout(r, LINGER_MS));
    return { value, mqtt: client ? "connected" : "error", error };
  } finally {
    client?.end(true);
  }
}

/** Whatever went wrong with the MQTT connection. Only the administrator sees it. */
const overMqtt = (err: unknown) => wrap(errorMessage(err), (m) => pair(`MQTT: ${m.en}`, `MQTT: ${m.pt}`));

type Boot = Awaited<ReturnType<BydClient["mqttBootstrap"]>>;
const mqttOptions = (boot: Boot) => ({
  clientId: boot.clientId,
  username: boot.username,
  password: boot.password,
  protocolVersion: 5 as const,
  keepalive: 120,
  rejectUnauthorized: true, // only a server with a valid certificate
});

function onMessage(uid: UserId, topic: string, payload: Buffer, contentKey: string): void {
  try {
    const plain = aesDecryptUtf8(payload.toString("ascii").replace(/\s+/g, ""), contentKey);
    handlePush(uid, JSON.parse(plain) as Json);
  } catch {
    // Payload for another session of the account, or a stale key.
    record(uid, { vin: null, source: "mqtt", event: "encrypted", summary: pair("Encrypted message that couldn't be read (from another session of the account, or an old key)", "Mensagem cifrada que não foi possível ler (de outra sessão da conta ou chave antiga)"), raw: { topic, bytes: payload.length } });
  }
}

async function connectMqtt(state: CollectorState): Promise<void> {
  const { uid } = state;
  if (!alive(state) || !flag(uid, "BYD_MQTT")) return;
  state.mqtt = "connecting";
  try {
    const c = getClient(uid);
    // Logins paused (BYD refused one): wait for the pause instead of asking again.
    if (!c.hasSession() && !autoLoginAllowed(c.config)) {
      // Wait quietly until a person's request logs in again.
      state.mqtt = "error";
      const blockedUntil = loginBlockedUntil(c.config);
      if (state.mqttTimer) clearTimeout(state.mqttTimer);
      state.mqttTimer = setTimeout(() => {
        state.mqttTimer = undefined;
        void connectMqtt(state);
      }, blockedUntil ? Math.max(60_000, blockedUntil - Date.now() + 5_000) : 60_000);
      return;
    }
    await listVehicles(uid);
    const boot = await c.mqttBootstrap();
    if (!alive(state)) return;
    const client = mqtt.connect(boot.url, {
      ...mqttOptions(boot),
      reconnectPeriod: 30_000,
      connectTimeout: 30_000,
    });
    state.client = client;
    let failures = 0;
    client.on("connect", () => {
      state.mqtt = "connected";
      failures = 0;
      state.mqttFailures = 0;
      client.subscribe(boot.topic, { qos: 0 });
      log("MQTT connected");
      record(uid, { vin: null, source: "system", event: "mqtt-connected", summary: pair("Connected to BYD's real-time notifications (MQTT)", "Ligado às notificações em tempo real da BYD (MQTT)") });
    });
    client.on("message", (topic, payload) => onMessage(uid, topic, payload, boot.contentKey));
    client.on("error", (err) => {
      state.mqtt = "error";
      state.lastError = overMqtt(err);
      record(uid, { vin: null, source: "system", event: "mqtt-error", summary: state.lastError, level: "error" });
      if (++failures >= 3) {
        // Stop this client and try again later with fresh MQTT credentials.
        // The BYD session is kept: an MQTT error is not a reason to log in
        // again (only the API saying the session expired is), and every new
        // login risks BYD throttling the account (code 1033).
        client.end(true);
        if (state.client === client) state.client = undefined;
        scheduleMqtt(state);
      }
    });
  } catch (err) {
    state.mqtt = "error";
    const why = overMqtt(err);
    state.lastError = why;
    log("MQTT unavailable:", why.en);
    record(uid, { vin: null, source: "system", event: "mqtt-error", summary: state.lastError, level: "error" });
    scheduleMqtt(state);
  }
}

function handlePush(uid: UserId, msg: Json): void {
  const vin = typeof msg.vin === "string" ? msg.vin : null;
  if (!vin) {
    record(uid, { vin: null, source: "mqtt", event: String(msg.event ?? "message"), summary: pair("Notice without a VIN", "Aviso sem VIN"), raw: msg });
    return;
  }
  const data = (msg.data && typeof msg.data === "object" ? msg.data : {}) as Json;
  const body = (data.respondData && typeof data.respondData === "object" ? data.respondData : msg) as Json;
  const event = String(msg.event ?? "");
  if (event === "vehicleInfo") {
    live(uid, vin, "mqtt", event, { realtime: body }, msg);
    const snap = snapshotFrom(body, "mqtt");
    if (snap) appendSnapshot(uid, vin, snap);
  } else if (event === "vehicleStatusPush") {
    // Flatten the *Dto sections into one realtime-like object.
    const flat: Json = {};
    for (const [k, v] of Object.entries(body)) {
      if (k.endsWith("Dto") && v && typeof v === "object") Object.assign(flat, v);
    }
    if (body.time && !flat.time) flat.time = body.time;
    live(uid, vin, "mqtt", event, { realtime: flat, ...(body.chargeStatusDto && typeof body.chargeStatusDto === "object" ? { charging: body.chargeStatusDto as Json } : {}) }, msg);
    const prev = lastSnapshot(uid, vin);
    const snap = snapshotFrom({ ...flat }, "mqtt", { charging: body.chargeStatusDto as Json | undefined });
    if (snap) {
      // Partial push: fill gaps from the last known state.
      appendSnapshot(uid, vin, {
        ...snap,
        soc: snap.soc ?? prev?.soc ?? null,
        odoKm: snap.odoKm ?? prev?.odoKm ?? null,
        charging: snap.charging ?? prev?.charging ?? null,
      });
    }
  } else if (event === "smartCharge") {
    live(uid, vin, "mqtt", event, { charging: body }, msg);
    const prev = lastSnapshot(uid, vin);
    const snap = snapshotFrom({ time: body.updateTime ?? body.time, elecPercent: body.soc, totalMileage: prev?.odoKm ?? null }, "mqtt", { charging: body });
    if (snap) appendSnapshot(uid, vin, { ...snap, odoKm: snap.odoKm ?? prev?.odoKm ?? null });
  } else {
    // A GPS reply: keep it for the poll that asked for it (see locate()).
    if (event === "remoteControl") {
      const f = fixFromGps(msg, Date.now());
      if (f) gpsPushes(uid).set(vin, f);
    }
    // Unknown push (e.g. a remote command result): pages re-read the server's copy.
    live(uid, vin, "mqtt", event, undefined, msg);
  }
}
