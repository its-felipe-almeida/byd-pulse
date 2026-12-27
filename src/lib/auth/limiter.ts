import "server-only";
import { createHash } from "node:crypto";
import { db } from "@/lib/cloud/mirror";
import { CLOUD } from "@/lib/cloud/queue";

/**
 * Slows down password guessing. Failures count per address and in total,
 * because an address can be faked. Attempts that would reach BYD have a much
 * lower limit, per e-mail and for this server: BYD blocks repeated logins.
 * Those of somebody new, which anybody can make, have a count of their own, so
 * they never use up the attempts of the people who already have an account.
 */
const WINDOW_MS = 10 * 60_000;
const PER_ADDRESS = 8;
const TOTAL = 40;
const BYD_WINDOW_MS = 60 * 60_000;
const BYD_PER_EMAIL = 5;
const BYD_TOTAL = 12;
const JOIN_PER_ADDRESS = 5;
const JOIN_TOTAL = 10;

interface Attempt {
  at: number;
  /** Address, or e-mail for the attempts that ask BYD. */
  by: string;
}
const g = globalThis as unknown as { bydAttempts?: { local: Attempt[]; byd: Attempt[]; join: Attempt[] } };
const state = (g.bydAttempts ??= { local: [], byd: [], join: [] });

type Counted = { succeeded: () => Promise<void> } | null;

/** In the cloud the count is kept in Supabase, because every server has its own memory. */
async function cloudAttempt(name: string, by: string, windowMs: number, max: number, total: number): Promise<Counted> {
  const bucket = `${name}:${createHash("sha256").update(by).digest("hex").slice(0, 24)}`;
  const ok = (p_bucket: string, p_max: number) => db().rpc("pulse_attempt", { p_bucket, p_seconds: windowMs / 1000, p_max }) as Promise<boolean>;
  if (!(await ok(bucket, max)) || !(await ok(`${name}:*`, total))) return null;
  return { succeeded: async () => void (await db().rpc("pulse_attempts_clear", { p_bucket: bucket })) };
}

/** Counts the attempt before it is checked, so parallel ones cannot slip through. Null when over the limit. */
export async function startAttempt(ip: string): Promise<Counted> {
  if (CLOUD) return cloudAttempt("login", ip, WINDOW_MS, PER_ADDRESS, TOTAL);
  const now = Date.now();
  state.local = state.local.filter((a) => now - a.at < WINDOW_MS);
  if (state.local.length >= TOTAL || state.local.filter((a) => a.by === ip).length >= PER_ADDRESS) return null;
  const attempt = { at: now, by: ip };
  state.local.push(attempt);
  return {
    succeeded: async () => {
      state.local = state.local.filter((a) => a !== attempt && a.by !== ip);
    },
  };
}

/** The same for attempts that ask BYD. */
export async function startBydAttempt(email: string): Promise<Counted> {
  if (CLOUD) return cloudAttempt("byd", email, BYD_WINDOW_MS, BYD_PER_EMAIL, BYD_TOTAL);
  const now = Date.now();
  state.byd = state.byd.filter((a) => now - a.at < BYD_WINDOW_MS);
  if (state.byd.length >= BYD_TOTAL || state.byd.filter((a) => a.by === email).length >= BYD_PER_EMAIL) return null;
  state.byd.push({ at: now, by: email });
  return {
    succeeded: async () => {
      state.byd = state.byd.filter((a) => a.by !== email);
    },
  };
}

/** The same for somebody who has no account here yet. */
export async function startJoinAttempt(ip: string): Promise<Counted> {
  if (CLOUD) return cloudAttempt("join", ip, BYD_WINDOW_MS, JOIN_PER_ADDRESS, JOIN_TOTAL);
  const now = Date.now();
  state.join = state.join.filter((a) => now - a.at < BYD_WINDOW_MS);
  if (state.join.length >= JOIN_TOTAL || state.join.filter((a) => a.by === ip).length >= JOIN_PER_ADDRESS) return null;
  state.join.push({ at: now, by: ip });
  return {
    succeeded: async () => {
      state.join = state.join.filter((a) => a.by !== ip);
    },
  };
}
