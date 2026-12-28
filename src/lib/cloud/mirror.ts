import "server-only";
import { randomUUID } from "node:crypto";
import { mkdirSync, renameSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import path from "node:path";
import { server } from "@/lib/users/registry";
import { docRow, keys, lineRow, rowKey, supabase, unpack, type Keys } from "./format.mjs";
import { CLOUD, CLOUD_DIR, cloudProblem, queue } from "./queue";
import { pair } from "@/lib/i18n/lang";
import { Failure, messageOf, wrap } from "@/lib/i18n/message";

/**
 * Keeps the temporary data/ of this server equal to what is in Supabase:
 * pullDocs() before a request, pullLines() when a route needs readings or
 * events, flush() before answering. See queue.ts for why.
 */
type Row = { id: number; k: string; body: string };
interface Stream {
  rows: Map<number, string>;
  min: number;
  max: number;
  /** Every line is here, not only the newest. */
  full: boolean;
}
interface Mirror {
  fresh: boolean;
  /** Row -> what is applied here. */
  docs: Map<string, { version: number; path: string }>;
  streams: Map<string, Stream>;
  sending: { docs: Set<string>; lines: { path: string; line: string }[] };
  flushing: Promise<void>;
  keys?: Keys;
  api?: ReturnType<typeof supabase>;
}
const g = globalThis as unknown as {
  bydMirror?: Mirror;
  bydRevoked?: unknown;
  bydUserState?: Map<string, Map<string, unknown>>;
};
const m: Mirror = (g.bydMirror ??= { fresh: true, docs: new Map(), streams: new Map(), sending: { docs: new Set(), lines: [] }, flushing: Promise.resolve() });

export const cloudKeys = () => (m.keys ??= keys(process.env.BYD_SECRET_KEY ?? ""));
export const db = () => (m.api ??= supabase(process.env.SUPABASE_URL ?? "", process.env.SUPABASE_SECRET_KEY ?? ""));

function put(rel: string, content: string, at?: string): void {
  const file = path.join(/*turbopackIgnore: true*/ CLOUD_DIR, rel);
  mkdirSync(/*turbopackIgnore: true*/ path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${randomUUID()}.tmp`;
  writeFileSync(/*turbopackIgnore: true*/ tmp, content, { mode: 0o600 });
  if (at) utimesSync(/*turbopackIgnore: true*/ tmp, new Date(at), new Date(at));
  renameSync(/*turbopackIgnore: true*/ tmp, file);
}

/** Another server changed this file: forget what this one remembers from it. */
function forget(rel: string): void {
  if (rel === "revoked-sessions.json") g.bydRevoked = undefined;
  const [, id, name] = /^users\/([a-f0-9]{16})\/(.+)$/.exec(rel) ?? [];
  const mine = id ? g.bydUserState?.get(id) : undefined;
  if (!mine) return;
  const byd = mine.get("byd") as { client?: unknown; vehicles?: unknown; cache: Map<string, unknown>; rare: Map<string, unknown> } | undefined;
  if (name === "byd-session" || name === "settings.json") {
    if (byd) byd.client = undefined;
  } else if (name === "byd-login-block.json") mine.delete("login-block");
  else if (name === "vehicles.json") {
    if (byd) byd.vehicles = undefined;
  } else if (name.startsWith("overview-")) {
    byd?.cache.clear();
    byd?.rare.clear();
  } else if (name === "collector.json") mine.delete("parkFix");
  else if (name === "known.json") (mine.get("live") as { known: Map<string, unknown> } | undefined)?.known.clear();
  else if (name.endsWith(".trip-prices.json")) mine.delete("tripPrices");
  else if (name.endsWith(".charge-prices.json")) mine.delete("chargePrices");
  else if (name === "history/events.jsonl") {
    const live = mine.get("live") as { loaded: boolean; events: unknown[] } | undefined;
    if (live) {
      live.loaded = false;
      live.events = [];
    }
  } else if (name.endsWith(".jsonl")) mine.delete("history");
}

const unsent = (p: string) => queue.docs.has(p) || m.sending.docs.has(p);

/** Bring the small files up to date (settings, sessions, people, last reading…). */
export async function pullDocs(): Promise<void> {
  if (!CLOUD) return;
  const problem = cloudProblem();
  if (problem) throw new Failure(problem);
  if (m.fresh) {
    m.fresh = false;
    rmSync(/*turbopackIgnore: true*/ CLOUD_DIR, { recursive: true, force: true });
    mkdirSync(/*turbopackIgnore: true*/ CLOUD_DIR, { recursive: true, mode: 0o700 });
  }
  const list = (await db().get("pulse_docs?select=key,version")) as { key: string; version: number }[];
  const changed = list.filter((d) => (m.docs.get(d.key)?.version ?? 0) < d.version).map((d) => d.key);
  for (let i = 0; i < changed.length; i += 50) {
    const rows = (await db().get(`pulse_docs?select=key,version,body,updated_at&key=in.(${changed.slice(i, i + 50).join(",")})`)) as {
      key: string;
      version: number;
      body: string | null;
      updated_at: string;
    }[];
    for (const r of rows) {
      const had = m.docs.get(r.key);
      if (had && had.version >= r.version) continue; // written here meanwhile
      let rel = had?.path;
      let content: string | null = null;
      if (r.body !== null) {
        let plain: string;
        try {
          plain = unpack(cloudKeys(), r.body, r.key);
        } catch {
          throw new Failure(pair("BYD_SECRET_KEY isn't the key that encrypted the data stored in Supabase", "A chave BYD_SECRET_KEY não é a que cifrou os dados guardados na Supabase"));
        }
        ({ path: rel, content } = JSON.parse(plain) as { path: string; content: string });
      }
      if (!rel) continue; // deleted before this server ever saw it
      if (unsent(rel)) continue;
      m.docs.set(r.key, { version: r.version, path: rel });
      if (content === null) rmSync(/*turbopackIgnore: true*/ path.join(CLOUD_DIR, rel), { force: true });
      else put(rel, content, r.updated_at);
      forget(rel);
    }
  }
  server.ready = true;
}

const PAGE = 1000;
const TAIL = 300;
/** Newer lines are asked for with some overlap: two servers writing at once can finish out of order. */
const OVERLAP = 50;

/** Bring a file of readings or events up to date: only its newest lines, or all of them. */
export async function pullLines(file: string, all: boolean): Promise<void> {
  if (!CLOUD) return;
  const rel = path.relative(CLOUD_DIR, file).split(path.sep).join("/");
  const key = rowKey(cloudKeys(), rel);
  const st: Stream = m.streams.get(rel) ?? { rows: new Map(), min: Infinity, max: 0, full: false };
  const first = !m.streams.has(rel);
  let added = false;
  const take = (rows: Row[]) => {
    for (const r of rows) {
      st.min = Math.min(st.min, r.id);
      st.max = Math.max(st.max, r.id);
      if (st.rows.has(r.id)) continue;
      st.rows.set(r.id, unpack(cloudKeys(), r.body, `${key}:${r.k}`));
      added = true;
    }
  };
  const ask = (rest: string) => db().get(`pulse_lines?select=id,k,body&key=eq.${key}&${rest}`) as Promise<Row[]>;
  if (first) {
    const limit = all ? PAGE : TAIL;
    const rows = await ask(`order=id.desc&limit=${limit}`);
    take(rows);
    st.full = rows.length < limit;
  } else {
    for (let from = st.max - OVERLAP; ; from = st.max) {
      const rows = await ask(`id=gt.${from}&order=id.asc&limit=${PAGE}`);
      take(rows);
      if (rows.length < PAGE) break;
    }
  }
  while (all && !st.full) {
    const rows = await ask(`id=lt.${st.min}&order=id.desc&limit=${PAGE}`);
    take(rows);
    st.full = rows.length < PAGE;
  }
  const now = m.streams.get(rel);
  if (now && now !== st) return pullLines(file, all); // loaded by another request meanwhile
  m.streams.set(rel, st);
  if (!added && !first) return;
  const waiting = [...m.sending.lines, ...queue.lines].filter((l) => l.path === rel).map((l) => l.line);
  const lines = [...[...st.rows].sort((a, b) => a[0] - b[0]).map(([, line]) => line), ...waiting];
  put(rel, lines.length ? lines.join("\n") + "\n" : "");
  forget(rel);
}

async function send(): Promise<void> {
  if (!queue.docs.size && !queue.lines.length && !queue.dropped.length) return;
  const docs = new Map(queue.docs);
  const lines = queue.lines;
  const dropped = queue.dropped;
  queue.docs.clear();
  queue.lines = [];
  queue.dropped = [];
  m.sending = { docs: new Set(docs.keys()), lines };
  const k = cloudKeys();
  try {
    const args = {
      p_docs: [...docs].map(([p, content]) => (content === null ? { ...docRow(k, p, ""), body: null } : docRow(k, p, content))),
      p_lines: lines.map((l) => lineRow(k, l.path, l.line)),
    };
    // Saving the same thing twice changes nothing, so one more try is safe.
    const saved = (await db().rpc("pulse_save", args).catch(() => db().rpc("pulse_save", args))) as {
      docs: { key: string; version: number }[];
      lines: { id: number; key: string; k: string }[];
    };
    const byKey = new Map([...docs.keys()].map((p) => [rowKey(k, p), p]));
    for (const d of saved.docs) if ((m.docs.get(d.key)?.version ?? 0) < d.version) m.docs.set(d.key, { version: d.version, path: byKey.get(d.key)! });
    const byLine = new Map(args.p_lines.map((r, i) => [`${r.key}:${r.k}`, lines[i]]));
    for (const l of saved.lines) {
      const mine = byLine.get(`${l.key}:${l.k}`)!;
      m.streams.get(mine.path)?.rows.set(l.id, mine.line);
    }
    for (const id of dropped) {
      await db().rpc("pulse_drop_owner", { p_owner: id });
      for (const p of m.streams.keys()) if (p.startsWith(`users/${id}/`)) m.streams.delete(p);
    }
  } catch (err) {
    // Kept for the next try, unless something newer was written meanwhile.
    for (const [p, c] of docs) if (!queue.docs.has(p)) queue.docs.set(p, c);
    queue.lines = [...lines, ...queue.lines];
    queue.dropped = [...dropped, ...queue.dropped];
    throw err;
  } finally {
    m.sending = { docs: new Set(), lines: [] };
  }
}

/** Save everything written since the last time. Resolves once it is in Supabase. */
export function flush(): Promise<void> {
  if (!CLOUD) return Promise.resolve();
  const run = m.flushing.then(send);
  m.flushing = run.catch(() => {});
  return run;
}

/** For the proxy and the API: the data is in Supabase and could not be read or saved. */
export const unreachable = (err: unknown) => wrap(messageOf(err), (m) => pair(`The dashboard's data couldn't be reached: ${m.en}`, `Não foi possível chegar aos dados do painel: ${m.pt}`));

const unavailable = (err: unknown) => {
  console.error("[byd-pulse] Supabase:", (err as Error).message);
  return Response.json({ error: unreachable(err) }, { status: 503 });
};

/** Wraps an API route: current data before it runs, everything saved before it answers. */
export function stored<A extends unknown[]>(handler: (...args: A) => Promise<Response>): (...args: A) => Promise<Response> {
  if (!CLOUD) return handler;
  return async (...args) => {
    try {
      await pullDocs();
    } catch (err) {
      return unavailable(err);
    }
    const res = await handler(...args);
    try {
      await flush();
    } catch (err) {
      return unavailable(err);
    }
    return res;
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Longer than any reading of the car: a server that dies frees it by itself. */
const LOCK_SECONDS = 240;

/**
 * One server at a time talks to BYD for a person. BYD allows one MQTT
 * connection per account, and a new login can end the session of the previous
 * one. Null when somebody else is still at it after `waitMs`.
 */
export async function alone<T>(id: string, waitMs: number, fn: () => Promise<T>): Promise<{ value: T } | null> {
  if (!CLOUD) return { value: await fn() };
  const holder = randomUUID();
  const args = { p_name: `byd:${id}`, p_holder: holder };
  for (const end = Date.now() + waitMs; !(await db().rpc("pulse_lock", { ...args, p_seconds: LOCK_SECONDS })); await sleep(1500)) {
    if (Date.now() >= end) return null;
  }
  try {
    await pullDocs(); // what the previous one left, the BYD session above all
    return { value: await fn() };
  } finally {
    await flush().catch((err) => console.error("[byd-pulse] Supabase:", (err as Error).message));
    await db().rpc("pulse_unlock", args).catch(() => {});
  }
}

/**
 * Every change to the list of people goes through here. The list is one file
 * and the last one to save it wins, so two servers changing it at once would
 * lose a person or go past the limit of accounts.
 */
export async function changingPeople<T>(fn: () => T): Promise<T> {
  const turn = await alone("people", 30_000, async () => fn());
  if (!turn) throw new Failure(pair("The dashboard is busy. Try again in a minute.", "O painel está ocupado. Tenta de novo daqui a um minuto."));
  return turn.value;
}

