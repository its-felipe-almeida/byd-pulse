import "server-only";

/**
 * Slows down password guessing. Failures count per address and in total,
 * because an address can be faked. Attempts that would reach BYD have a much
 * lower limit: BYD blocks the account itself after repeated logins.
 */
const WINDOW_MS = 10 * 60_000;
const PER_ADDRESS = 8;
const TOTAL = 40;
const BYD_WINDOW_MS = 60 * 60_000;
const BYD_TOTAL = 5;

interface Attempt {
  at: number;
  ip: string;
}
const g = globalThis as unknown as { bydAttempts?: { local: Attempt[]; byd: Attempt[] } };
const state = (g.bydAttempts ??= { local: [], byd: [] });

/** Counts the attempt before it is checked, so parallel ones cannot slip through. Null when over the limit. */
export function startAttempt(ip: string): { succeeded: () => void } | null {
  const now = Date.now();
  state.local = state.local.filter((a) => now - a.at < WINDOW_MS);
  if (state.local.length >= TOTAL || state.local.filter((a) => a.ip === ip).length >= PER_ADDRESS) return null;
  const attempt = { at: now, ip };
  state.local.push(attempt);
  return {
    succeeded: () => {
      state.local = state.local.filter((a) => a !== attempt && a.ip !== ip);
    },
  };
}

/** The same for attempts that ask BYD. */
export function startBydAttempt(): { succeeded: () => void } | null {
  const now = Date.now();
  state.byd = state.byd.filter((a) => now - a.at < BYD_WINDOW_MS);
  if (state.byd.length >= BYD_TOTAL) return null;
  state.byd.push({ at: now, ip: "" });
  return {
    succeeded: () => {
      state.byd = [];
    },
  };
}
