/** When a cron call reads the car: the same rule for the call itself (car.ts) and for the time shown in Agora (status.ts). */
const CRON_EVERY_MS = 5 * 60_000;
/** The cron job is never exactly on time: a reading due within this long is made now. */
const EARLY_MS = 90_000;
/** A call seen this recently, with its reading still due, is reading the car right now. */
const READING_MS = 3 * 60_000;

/** Whether a cron call made at `at` reads the car. */
export const isDue = (nextAt: number, at: number) => nextAt - EARLY_MS <= at;

/** The cron call that makes the next reading: the calls keep the pace of the last one, and the first with the reading due makes it. */
export function nextCronReading(nextAt: number, lastCall: number, now: number): number {
  if (nextAt > 0 && isDue(nextAt, lastCall) && now - lastCall < READING_MS) return lastCall;
  // A call can be some seconds late.
  const from = Math.max(nextAt - EARLY_MS, now - 30_000);
  return lastCall + Math.max(1, Math.ceil((from - lastCall) / CRON_EVERY_MS)) * CRON_EVERY_MS;
}
