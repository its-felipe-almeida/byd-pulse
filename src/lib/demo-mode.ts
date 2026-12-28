/**
 * The demonstration: whoever isn't signed in can walk through the dashboard as a common user, with the made-up car of
 * demo-car.ts. proxy.ts answers its API requests by itself (demo-api.ts), so none of the routes that read somebody's
 * data ever gets one. The cookie holds only when it started. No imports here: the server and the browser both use this file.
 */
export const DEMO_COOKIE = "byd_demo";
/** Opening this address starts it. */
export const DEMO_PAGE = "/demo";

/** After this long the car starts again from the beginning, so that it isn't found with the same charge long finished. */
const LASTS_MS = 12 * 3_600_000;

/** When the demonstration in this cookie started, or null if it is too old or isn't a time. */
export function demoStart(cookie: string | undefined, now: number): number | null {
  const at = /^\d{13}$/.test(cookie ?? "") ? Number(cookie) : NaN;
  return at <= now && now - at < LASTS_MS ? at : null;
}
