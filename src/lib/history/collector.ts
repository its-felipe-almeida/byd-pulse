import "server-only";
import mqtt, { type MqttClient } from "mqtt";
import { aesDecryptUtf8 } from "@/lib/byd/crypto";
import { getClient, listVehicles, errorMessage, mergeLive } from "@/lib/byd/service";
import { autoLoginAllowed, loginBlockedUntil } from "@/lib/byd/client";
import { record } from "@/lib/live/bus";
import { isDemoMode } from "@/lib/byd/config";
import { flag, numSetting } from "@/lib/settings/store";
import type { Json } from "@/lib/byd/types";
import { appendSnapshot as storeSnapshot, lastSnapshot, snapshotFrom } from "./store";
import type { Snapshot } from "./types";

/** Store a reading and tell open pages when the history changed. */
function appendSnapshot(vin: string, snap: Snapshot): void {
  if (storeSnapshot(vin, snap)) record({ vin, source: "system", event: "history", summary: "Nova leitura gravada no histórico" });
}

/** Log an event, push its fields to open pages and into the server's cached overview. */
function live(vin: string, source: "mqtt" | "poll", event: string, patch: { realtime?: Json; charging?: Json } | undefined, raw: unknown): void {
  if (patch && (patch.realtime || patch.charging)) mergeLive(vin, patch, Date.now());
  record({ vin, source, event, patch, raw });
}

/**
 * Background collector. The BYD cloud keeps no history of charges or trips,
 * so this process records the car's state over time:
 *  - MQTT: the BYD push channel delivers updates without waking the car.
 *  - Polling: every BYD_POLL_MINUTES (default 30) it asks the car for fresh
 *    data, every 5 minutes while it is charging or moving.
 * It only runs while the Next.js server runs.
 */
interface CollectorState {
  running: boolean;
  mqtt: "off" | "connecting" | "connected" | "error";
  lastPoll: number | null;
  lastError: string | null;
  pollMinutes: number;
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

const g = globalThis as unknown as { bydCollector?: CollectorState };

export function collectorStatus(): Omit<CollectorState, "timer" | "client"> {
  const s = g.bydCollector;
  if (!s) return { running: false, mqtt: "off", lastPoll: null, lastError: null, pollMinutes: pollMinutes() };
  return { running: s.running, mqtt: s.mqtt, lastPoll: s.lastPoll, lastError: s.lastError, pollMinutes: s.pollMinutes };
}

function pollMinutes(): number {
  const n = numSetting("BYD_POLL_MINUTES", 30);
  return n >= 0 ? n : 30;
}

const ACTIVE_POLL_MS = 5 * 60_000;
const log = (...a: unknown[]) => console.log("[byd-collector]", ...a);

/** Stop polling and MQTT, e.g. before applying new settings. */
export function stopCollector(): void {
  const s = g.bydCollector;
  if (!s) return;
  s.running = false;
  if (s.timer) clearTimeout(s.timer);
  if (s.mqttTimer) clearTimeout(s.mqttTimer);
  s.client?.end(true);
  s.client = undefined;
  s.mqtt = "off";
}

/** Apply new settings: stop, then start again if it should run. */
export function restartCollector(): void {
  stopCollector();
  g.bydCollector = undefined;
  if (flag("BYD_COLLECTOR") && !isDemoMode()) startCollector();
  record({ vin: null, source: "system", event: "settings", summary: "Definições aplicadas: recolha em segundo plano reiniciada" });
}

const alive = (state: CollectorState) => state.running && g.bydCollector === state;

export function startCollector(): void {
  if (g.bydCollector?.running) return;
  const state: CollectorState = { running: true, mqtt: "off", lastPoll: null, lastError: null, pollMinutes: pollMinutes() };
  g.bydCollector = state;
  log(`iniciado (consulta a cada ${state.pollMinutes} min, 5 min durante carga/viagem)`);
  void connectMqtt(state);
  if (state.pollMinutes > 0) {
    const tick = async () => {
      if (!alive(state)) return;
      let active = false;
      // No session and BYD refused the last login: don't ask BYD at all.
      const c = getClient();
      if (!c.hasSession() && !autoLoginAllowed(c.config)) {
        state.lastError = "Recolha em pausa: a BYD recusou o último login. Abre o painel ou carrega em Atualizar para tentar de novo.";
        state.timer = setTimeout(tick, 60_000);
        return;
      }
      try {
        active = await pollAll(state);
      } catch (err) {
        state.lastError = errorMessage(err);
        log("falha na consulta:", state.lastError);
        record({ vin: null, source: "poll", event: "poll-error", summary: `Falha na consulta ao carro: ${state.lastError}`, level: "error" });
      }
      if (!alive(state)) return;
      const next = active ? ACTIVE_POLL_MS : state.pollMinutes * 60_000;
      state.timer = setTimeout(tick, next);
    };
    state.timer = setTimeout(tick, 5_000);
  }
}

/** Poll every car once. Returns true when a car is charging or moving. */
async function pollAll(state: CollectorState): Promise<boolean> {
  const c = getClient();
  const { vehicles } = await listVehicles();
  let active = false;
  for (const v of vehicles) {
    const vin = String(v.vin ?? "");
    if (!vin) continue;
    const energyType = Math.max(0, Number(v.energyType ?? 0));
    const before = lastSnapshot(vin);
    const rt = await c.getRealtime(vin, energyType);
    const charging = await c.getChargingHome(vin).catch(() => null);
    let snap = snapshotFrom(rt, "poll", { charging });
    if (!snap) continue;
    const moved = before?.odoKm != null && snap.odoKm != null && snap.odoKm > before.odoKm;
    const chargeChanged = before && before.charging !== snap.charging;
    // Location only when something happened, to avoid waking the car twice.
    if (!before || moved || chargeChanged) {
      const gps = await c.getGps(vin).catch(() => null);
      snap = snapshotFrom(rt, "poll", { charging, gps }) ?? snap;
    }
    appendSnapshot(vin, snap);
    live(vin, "poll", "poll", { realtime: rt, ...(charging ? { charging } : {}) }, { realtime: rt, charging });
    active ||= snap.charging === true || (snap.speed ?? 0) > 0 || moved;
  }
  state.lastPoll = Date.now();
  state.lastError = null;
  return active;
}

/**
 * Light check requested by an open page ("atualização automática"): realtime +
 * charging only, no GPS. BYD does not push lock/door changes by itself, so this
 * is what keeps an open page current. Shared and throttled across tabs.
 */
const gq = globalThis as unknown as { bydQuick?: Map<string, { at: number; pending?: Promise<void> }> };
const quick = (gq.bydQuick ??= new Map());
const QUICK_MIN_MS = 25_000;

export async function quickPoll(vin: string): Promise<{ skipped: boolean }> {
  const q = quick.get(vin) ?? { at: 0 };
  if (q.pending) return q.pending.then(() => ({ skipped: true }));
  if (Date.now() - q.at < QUICK_MIN_MS) return { skipped: true };
  const run = (async () => {
    const c = getClient();
    const { vehicles } = await listVehicles();
    const v = vehicles.find((x) => x.vin === vin);
    if (!v) throw new Error(`Veículo ${vin} não encontrado nesta conta`);
    const energyType = Math.max(0, Number(v.energyType ?? 0));
    const rt = await c.getRealtime(vin, energyType);
    const charging = await c.getChargingHome(vin).catch(() => null);
    const snap = snapshotFrom(rt, "poll", { charging });
    if (snap) appendSnapshot(vin, snap);
    if (rt && typeof rt === "object") mergeLive(vin, { realtime: rt, ...(charging ? { charging } : {}) }, Date.now());
    record({
      vin,
      source: "poll",
      event: "auto",
      summary: "Consulta automática (página aberta)",
      patch: { realtime: rt, ...(charging ? { charging } : {}) },
      raw: { realtime: rt, charging },
    });
  })();
  quick.set(vin, { at: Date.now(), pending: run });
  try {
    await run;
  } catch (err) {
    record({ vin, source: "poll", event: "poll-error", summary: `Falha na consulta automática: ${errorMessage(err)}`, level: "error" });
    throw err;
  } finally {
    quick.set(vin, { at: Date.now() });
  }
  return { skipped: false };
}

async function connectMqtt(state: CollectorState): Promise<void> {
  if (!alive(state) || !flag("BYD_MQTT")) return;
  state.mqtt = "connecting";
  try {
    const c = getClient();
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
    await listVehicles();
    const boot = await c.mqttBootstrap();
    if (!alive(state)) return;
    const client = mqtt.connect(boot.url, {
      clientId: boot.clientId,
      username: boot.username,
      password: boot.password,
      protocolVersion: 5,
      keepalive: 120,
      reconnectPeriod: 30_000,
      connectTimeout: 30_000,
      rejectUnauthorized: true, // only a server with a valid certificate
    });
    state.client = client;
    let failures = 0;
    client.on("connect", () => {
      state.mqtt = "connected";
      failures = 0;
      state.mqttFailures = 0;
      client.subscribe(boot.topic, { qos: 0 });
      log("MQTT conectado");
      record({ vin: null, source: "system", event: "mqtt-connected", summary: "Ligado às notificações em tempo real da BYD (MQTT)" });
    });
    client.on("message", (_topic, payload) => {
      try {
        const plain = aesDecryptUtf8(payload.toString("ascii").replace(/\s+/g, ""), boot.contentKey);
        handlePush(JSON.parse(plain) as Json);
      } catch {
        // Payload for another session of the account, or a stale key.
        record({ vin: null, source: "mqtt", event: "encrypted", summary: "Mensagem cifrada que não foi possível ler (de outra sessão da conta ou chave antiga)", raw: { topic: _topic, bytes: payload.length } });
      }
    });
    client.on("error", (err) => {
      state.mqtt = "error";
      state.lastError = `MQTT: ${err.message}`;
      record({ vin: null, source: "system", event: "mqtt-error", summary: state.lastError, level: "error" });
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
    state.lastError = `MQTT: ${errorMessage(err)}`;
    log("MQTT indisponível:", state.lastError);
    record({ vin: null, source: "system", event: "mqtt-error", summary: state.lastError, level: "error" });
    scheduleMqtt(state);
  }
}

function handlePush(msg: Json): void {
  const vin = typeof msg.vin === "string" ? msg.vin : null;
  if (!vin) {
    record({ vin: null, source: "mqtt", event: String(msg.event ?? "mensagem"), summary: "Aviso sem VIN", raw: msg });
    return;
  }
  const data = (msg.data && typeof msg.data === "object" ? msg.data : {}) as Json;
  const body = (data.respondData && typeof data.respondData === "object" ? data.respondData : msg) as Json;
  const event = String(msg.event ?? "");
  if (event === "vehicleInfo") {
    live(vin, "mqtt", event, { realtime: body }, msg);
    const snap = snapshotFrom(body, "mqtt");
    if (snap) appendSnapshot(vin, snap);
  } else if (event === "vehicleStatusPush") {
    // Flatten the *Dto sections into one realtime-like object.
    const flat: Json = {};
    for (const [k, v] of Object.entries(body)) {
      if (k.endsWith("Dto") && v && typeof v === "object") Object.assign(flat, v);
    }
    if (body.time && !flat.time) flat.time = body.time;
    live(vin, "mqtt", event, { realtime: flat, ...(body.chargeStatusDto && typeof body.chargeStatusDto === "object" ? { charging: body.chargeStatusDto as Json } : {}) }, msg);
    const prev = lastSnapshot(vin);
    const snap = snapshotFrom({ ...flat }, "mqtt", { charging: body.chargeStatusDto as Json | undefined });
    if (snap) {
      // Partial push: fill gaps from the last known state.
      appendSnapshot(vin, {
        ...snap,
        soc: snap.soc ?? prev?.soc ?? null,
        odoKm: snap.odoKm ?? prev?.odoKm ?? null,
        charging: snap.charging ?? prev?.charging ?? null,
      });
    }
  } else if (event === "smartCharge") {
    live(vin, "mqtt", event, { charging: body }, msg);
    const prev = lastSnapshot(vin);
    const snap = snapshotFrom({ time: body.updateTime ?? body.time, elecPercent: body.soc, totalMileage: prev?.odoKm ?? null }, "mqtt", { charging: body });
    if (snap) appendSnapshot(vin, { ...snap, odoKm: snap.odoKm ?? prev?.odoKm ?? null });
  } else {
    // Unknown push (e.g. a remote command result): pages re-read the server's copy.
    live(vin, "mqtt", event, undefined, msg);
  }
}
