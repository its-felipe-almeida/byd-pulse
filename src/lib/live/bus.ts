import "server-only";
import { EventEmitter } from "node:events";
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Json } from "@/lib/byd/types";
import type { FieldChange, LiveEvent, LiveSource } from "./types";

/**
 * Everything the server receives about the car (BYD MQTT pushes, polls, manual
 * refreshes, connection changes) goes through here. Each event is diffed against
 * the last known state, kept in a ring buffer + data/history/events.jsonl, and
 * streamed to open pages via Server-Sent Events (/api/live/[vin]).
 */
const MAX = 500;
const FILE = path.join(process.cwd(), "data", "history", "events.jsonl");
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const KEEP_ON_DISK = 20_000;

interface LiveState {
  emitter: EventEmitter;
  events: LiveEvent[];
  known: Map<string, { realtime: Json; charging: Json }>;
  seq: number;
  loaded: boolean;
}

const g = globalThis as unknown as { bydLive?: LiveState };
const state: LiveState = (g.bydLive ??= (() => {
  const emitter = new EventEmitter();
  emitter.setMaxListeners(0);
  return { emitter, events: [], known: new Map(), seq: 0, loaded: false };
})());

function load(): void {
  if (state.loaded) return;
  state.loaded = true;
  try {
    if (!existsSync(FILE)) return;
    const lines = readFileSync(/*turbopackIgnore: true*/ FILE, "utf8").trim().split("\n").slice(-MAX);
    for (const line of lines) {
      try {
        state.events.push(JSON.parse(line) as LiveEvent);
      } catch {
        // torn line
      }
    }
    state.seq = state.events.reduce((m, e) => Math.max(m, e.id), 0);
  } catch {
    // history of events is best effort
  }
}

function persist(full: LiveEvent): void {
  // Readings with no change are logged without their payload, to keep the file small.
  // The merge data is only needed live; raw keeps what was received.
  const ev = !full.changes.length && (full.source === "poll" || full.source === "refresh") ? { ...full, patch: undefined, raw: undefined } : { ...full, patch: undefined };
  try {
    mkdirSync(path.dirname(FILE), { recursive: true });
    appendFileSync(FILE, JSON.stringify(ev) + "\n");
    if (statSync(FILE).size > MAX_FILE_BYTES) {
      // Keep the newest KEEP_ON_DISK events.
      const lines = readFileSync(/*turbopackIgnore: true*/ FILE, "utf8").trim().split("\n").slice(-KEEP_ON_DISK);
      writeFileSync(FILE, lines.join("\n") + "\n");
    }
  } catch {
    // best effort
  }
}

const NOISE = /(^time$|time$|Time$|timestamp|Timestamp|serial|Serial|requestId|^id$)/;

function diff(prev: Json, next: Json, section: "realtime" | "charging"): FieldChange[] {
  const out: FieldChange[] = [];
  for (const [key, value] of Object.entries(next)) {
    if (value === null || value === undefined || value === "" || typeof value === "object") continue;
    if (NOISE.test(key)) continue;
    const before = prev[key];
    if (before === undefined) continue; // first time we see it: not a change
    if (String(before) !== String(value)) out.push({ section, key, from: before as FieldChange["from"], to: value as FieldChange["to"] });
  }
  return out;
}

/** Set the baseline from a full reading, without logging changes twice. */
export function setKnown(vin: string, realtime: Json | null, charging: Json | null): FieldChange[] {
  const k = state.known.get(vin);
  const changes = k ? [...diff(k.realtime, realtime ?? {}, "realtime"), ...diff(k.charging, charging ?? {}, "charging")] : [];
  state.known.set(vin, { realtime: { ...(k?.realtime ?? {}), ...(realtime ?? {}) }, charging: { ...(k?.charging ?? {}), ...(charging ?? {}) } });
  return changes;
}

export function record(input: {
  vin: string | null;
  source: LiveSource;
  event: string;
  summary?: string;
  patch?: { realtime?: Json; charging?: Json };
  raw?: unknown;
  level?: LiveEvent["level"];
}): LiveEvent {
  load();
  const changes = input.vin && input.patch ? setKnown(input.vin, input.patch.realtime ?? null, input.patch.charging ?? null) : [];
  const ev: LiveEvent = {
    id: ++state.seq,
    at: Date.now(),
    vin: input.vin,
    source: input.source,
    event: input.event,
    summary: input.summary,
    level: input.level ?? "info",
    changes,
    patch: input.patch,
    raw: input.raw,
  };
  state.events.push(ev);
  if (state.events.length > MAX) state.events.splice(0, state.events.length - MAX);
  if (ev.source !== "demo") persist(ev);
  state.emitter.emit("event", ev);
  return ev;
}

export function recentEvents(vin: string, limit = 200): LiveEvent[] {
  load();
  return state.events.filter((e) => !e.vin || e.vin === vin).slice(-limit);
}

/** Every stored event for a car (newest last), for the events page. */
export function allEvents(vin: string): LiveEvent[] {
  load();
  const out: LiveEvent[] = [];
  const seen = new Set<number>();
  try {
    if (existsSync(FILE)) {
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
  // Events kept only in memory (demo, or a write that failed).
  for (const e of state.events) if ((!e.vin || e.vin === vin) && !seen.has(e.id)) out.push({ ...e, patch: undefined });
  return out.sort((a, b) => a.at - b.at || a.id - b.id);
}

export function subscribe(fn: (ev: LiveEvent) => void): () => void {
  state.emitter.on("event", fn);
  return () => {
    state.emitter.off("event", fn);
  };
}
