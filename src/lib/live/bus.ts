import "server-only";
import { EventEmitter } from "node:events";
import { existsSync, readFileSync, statSync } from "node:fs";
import { CLOUD } from "@/lib/cloud/queue";
import { appendPrivate, writePrivate } from "@/lib/security/files";
import { prepareUserDir, userFile, userState, type UserId } from "@/lib/users/registry";
import type { Json } from "@/lib/byd/types";
import type { Said } from "@/lib/i18n/message";
import { fillPairs, notePairs } from "./pairs";
import type { FieldChange, LiveEvent, LiveSource } from "./types";

/**
 * Everything the server receives about the car (BYD MQTT pushes, polls, manual
 * refreshes, connection changes) goes through here. Each event is diffed against
 * the last known state, kept in a ring buffer + the person's events.jsonl, and
 * streamed to open pages via Server-Sent Events (/api/live/[vin]).
 */
const MAX = 500;
export const eventsFile = (uid: UserId) => userFile(uid, "history", "events.jsonl");
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const KEEP_ON_DISK = 20_000;

interface LiveState {
  emitter: EventEmitter;
  events: LiveEvent[];
  known: Map<string, { realtime: Json; charging: Json }>;
  seq: number;
  loaded: boolean;
}

/** Each person has their own log and their own listeners: an event never reaches somebody else's page. */
const live = (uid: UserId) =>
  userState<LiveState>(uid, "live", () => {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(0);
    return { emitter, events: [], known: new Map(), seq: 0, loaded: false };
  });

function load(uid: UserId): LiveState {
  const state = live(uid);
  if (state.loaded) return state;
  state.loaded = true;
  try {
    const FILE = eventsFile(uid);
    if (!existsSync(/*turbopackIgnore: true*/ FILE)) return state;
    const lines = readFileSync(/*turbopackIgnore: true*/ FILE, "utf8").trim().split("\n").slice(-MAX);
    for (const line of lines) {
      try {
        state.events.push(JSON.parse(line) as LiveEvent);
      } catch {
        // torn line
      }
    }
    state.events = fillPairs(state.events);
    state.seq = state.events.reduce((m, e) => Math.max(m, e.id), 0);
  } catch {
    // history of events is best effort
  }
  return state;
}

function persist(uid: UserId, full: LiveEvent): void {
  // Readings with no change are logged without their payload, to keep the file small.
  // The merge data is only needed live; raw keeps what was received.
  const ev = !full.changes.length && (full.source === "poll" || full.source === "refresh") ? { ...full, patch: undefined, raw: undefined } : { ...full, patch: undefined };
  try {
    prepareUserDir(uid, "history");
    const FILE = eventsFile(uid);
    appendPrivate(FILE, JSON.stringify(ev));
    // In the cloud this is only part of the log; the cron job shortens the real one.
    if (!CLOUD && statSync(/*turbopackIgnore: true*/ FILE).size > MAX_FILE_BYTES) {
      // Keep the newest KEEP_ON_DISK events.
      const lines = readFileSync(/*turbopackIgnore: true*/ FILE, "utf8").trim().split("\n").slice(-KEEP_ON_DISK);
      writePrivate(FILE, lines.join("\n") + "\n");
    }
  } catch {
    // best effort
  }
}

const NOISE = /(^time$|time$|Time$|timestamp|Timestamp|serial|Serial|requestId|^id$)/;

/**
 * Values BYD sends when it has nothing to report (a sleeping car, a push that
 * only carries some fields): -129 anywhere, -1 outside temperatures, and 0 for
 * climate settings whose real values start at 1 (A/C 1 on / 2 off, seat and
 * wheel heating, set temperature). They are not a change and never overwrite
 * a known value; the raw event still shows them.
 */
const ZERO_IS_UNKNOWN = /(^airRunState$|HeatState$|VentilationState$|SettingTemp)/;
/** Fields known not to mean what their name says (charging connectState flips after every wake-up). */
const UNRELIABLE = new Set(["charging.connectState"]);

function isPlaceholder(key: string, value: unknown): boolean {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  if (Number.isNaN(n)) return false;
  if (n === -129) return true;
  if (n === -1 && !/temp/i.test(key)) return true;
  return n === 0 && ZERO_IS_UNKNOWN.test(key);
}

/** Drop placeholder fields: what is left is what the car actually reported. */
export function reported(fields: Json | null | undefined): Json | null {
  if (!fields) return null;
  const out: Json = {};
  for (const [k, v] of Object.entries(fields)) if (!isPlaceholder(k, v)) out[k] = v;
  return out;
}

function diff(prev: Json, next: Json, section: "realtime" | "charging"): FieldChange[] {
  const out: FieldChange[] = [];
  for (const [key, value] of Object.entries(next)) {
    if (value === null || value === undefined || value === "" || typeof value === "object") continue;
    if (NOISE.test(key) || UNRELIABLE.has(`${section}.${key}`)) continue;
    const before = prev[key];
    if (before === undefined) continue; // first time we see it: not a change
    if (String(before) !== String(value)) out.push({ section, key, from: before as FieldChange["from"], to: value as FieldChange["to"] });
  }
  return out;
}

/** In the cloud the next reading can happen on another server: the last known state goes along. */
const knownFile = (uid: UserId) => userFile(uid, "known.json");
type Known = Record<string, { realtime: Json; charging: Json }>;
function loadKnown(uid: UserId, state: LiveState): void {
  if (!CLOUD || state.known.size) return;
  try {
    if (existsSync(/*turbopackIgnore: true*/ knownFile(uid))) state.known = new Map(Object.entries(JSON.parse(readFileSync(/*turbopackIgnore: true*/ knownFile(uid), "utf8")) as Known));
  } catch {
    // Only means the first changes are not listed.
  }
}

/** Set the baseline from a full reading, without logging changes twice. */
function setKnown(state: LiveState, vin: string, realtime: Json | null, charging: Json | null): FieldChange[] {
  realtime = reported(realtime);
  charging = reported(charging);
  const k = state.known.get(vin);
  const changes = k ? [...diff(k.realtime, realtime ?? {}, "realtime"), ...diff(k.charging, charging ?? {}, "charging")] : [];
  const known = { realtime: { ...(k?.realtime ?? {}), ...(realtime ?? {}) }, charging: { ...(k?.charging ?? {}), ...(charging ?? {}) } };
  state.known.set(vin, known);
  return notePairs(changes, (section, key) => known[section][key]);
}

export function record(uid: UserId, input: {
  vin: string | null;
  source: LiveSource;
  event: string;
  summary?: Said;
  patch?: { realtime?: Json; charging?: Json };
  raw?: unknown;
  level?: LiveEvent["level"];
}): LiveEvent {
  const state = load(uid);
  if (input.vin && input.patch) loadKnown(uid, state);
  const changes = input.vin && input.patch ? setKnown(state, input.vin, input.patch.realtime ?? null, input.patch.charging ?? null) : [];
  if (CLOUD && input.vin && input.patch) {
    try {
      prepareUserDir(uid);
      writePrivate(knownFile(uid), JSON.stringify(Object.fromEntries(state.known)));
    } catch {
      // The person was removed meanwhile.
    }
  }
  // Several servers can write events at once in the cloud: numbered by the clock, two never share a number.
  state.seq = CLOUD ? Math.max(state.seq + 1, Date.now() * 1000 + Math.floor(Math.random() * 1000)) : state.seq + 1;
  const ev: LiveEvent = {
    id: state.seq,
    at: Date.now(),
    vin: input.vin,
    source: input.source,
    event: input.event,
    summary: input.summary,
    level: input.level ?? "info",
    changes,
    // The page only merges what the car actually reported.
    patch: input.patch
      ? { realtime: reported(input.patch.realtime) ?? undefined, charging: reported(input.patch.charging) ?? undefined }
      : undefined,
    raw: input.raw,
  };
  state.events.push(ev);
  if (state.events.length > MAX) state.events.splice(0, state.events.length - MAX);
  persist(uid, ev);
  state.emitter.emit("event", ev);
  return ev;
}

export function recentEvents(uid: UserId, vin: string, limit = 200): LiveEvent[] {
  return load(uid).events.filter((e) => !e.vin || e.vin === vin).slice(-limit);
}

/** Every stored event for a car (newest last), for the events page. */
export function allEvents(uid: UserId, vin: string): LiveEvent[] {
  const state = load(uid);
  const FILE = eventsFile(uid);
  const out: LiveEvent[] = [];
  const seen = new Set<number>();
  try {
    if (existsSync(/*turbopackIgnore: true*/ FILE)) {
      for (const line of readFileSync(/*turbopackIgnore: true*/ FILE, "utf8").split("\n")) {
        if (!line) continue;
        try {
          const e = JSON.parse(line) as LiveEvent;
          if (e.vin && e.vin !== vin) continue;
          out.push(e);
          seen.add(e.id);
        } catch {
          // torn line
        }
      }
    }
  } catch {
    // fall back to memory
  }
  // Events kept only in memory (a write that failed).
  for (const e of state.events) if ((!e.vin || e.vin === vin) && !seen.has(e.id)) out.push({ ...e, patch: undefined });
  return fillPairs(out.sort((a, b) => a.at - b.at || a.id - b.id));
}

export function subscribe(uid: UserId, fn: (ev: LiveEvent) => void): () => void {
  const { emitter } = live(uid);
  emitter.on("event", fn);
  return () => {
    emitter.off("event", fn);
  };
}
