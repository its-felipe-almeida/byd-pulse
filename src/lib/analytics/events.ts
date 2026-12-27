/**
 * What may be sent to Firebase Analytics, and nothing else. Each event lists its parameters and every value they
 * can take, so a plate, a VIN, a place, an e-mail or an error message has no way in: clean() drops what is not here.
 * Used by the browser (track.ts) and by the tests. The list is explained in docs/analytics.md.
 */

const RESULT = ["success", "error"] as const;

export const EVENTS = {
  // Account
  login: { method: ["byd"] },
  login_failed: { reason: ["refused", "rate_limited", "unavailable", "network"] },
  logout: {},
  // Agora
  car_refresh: { trigger: ["manual", "auto"], result: ["success", "timeout", "error"] },
  vehicle_switch: {},
  privacy_toggle: { state: ["on", "off"] },
  live_events_open: {},
  live_events_filter: { filter: ["all", "changes", "byd"] },
  raw_data_open: { from: ["search", "list"] },
  // Agora and Histórico
  maps_open: { from: ["location", "charge", "trip"] },
  // Histórico
  history_period: { period: ["all", "month", "week"] },
  chart_metric: { metric: ["km", "kwhUsed"] },
  list_more: { list: ["charges", "trips"] },
  charge_map_open: {},
  trip_map_open: {},
  trip_data_open: {},
  trip_json_open: {},
  trip_json_copy: {},
  price_save: { item: ["trip", "charge"], action: ["set", "default"], result: RESULT },
  // Eventos
  events_filter: { filter: ["period", "source", "type", "changes", "errors", "search"] },
  events_export: {},
  // Definições: which setting, never its value
  settings_save: {
    setting: ["travel_mode", "poll_minutes", "cache_seconds", "mqtt", "collector", "battery_kwh", "price_kwh", "currency"],
    action: ["set", "default"],
    result: RESULT,
  },
  // Administração: what was done, never to whom
  admin_action: { action: ["allow", "disallow", "remove", "transfer", "remove-legacy", "test-login", "restart-collector", "check-integrations"], result: RESULT },
  // A page that could not get its data
  load_error: { page: ["home", "history", "events", "settings", "admin"] },
} as const satisfies Record<string, Record<string, readonly string[]>>;

export type EventName = keyof typeof EVENTS;
export type EventParams<N extends EventName> = { [K in keyof (typeof EVENTS)[N]]: (typeof EVENTS)[N][K] extends readonly (infer V)[] ? V : never };

/** The same event with only the parameters and values listed above, or null for an unknown event. */
export function clean(name: string, params: Record<string, unknown> = {}): { name: string; params: Record<string, string> } | null {
  if (!Object.hasOwn(EVENTS, name)) return null;
  const allowed: Record<string, readonly string[]> = EVENTS[name as EventName];
  const out: Record<string, string> = {};
  for (const [key, values] of Object.entries(allowed)) {
    const value = params[key];
    if (typeof value === "string" && values.includes(value)) out[key] = value;
  }
  return { name, params: out };
}

/** Pages by address, with the title that is sent. Anything else is sent as "other", without its address. */
const PAGES: Record<string, string> = {
  "/home": "Agora",
  "/history": "Histórico",
  "/events": "Eventos",
  "/settings": "Definições",
  "/admin": "Administração",
  "/login": "Entrar",
};

/** Address and title of a page as sent to Google: never the query, the # part or the real title of the document. */
export function cleanPage(origin: string, pathname: string): { page_location: string; page_title: string } {
  const path = pathname.replace(/\/+$/, "") || "/";
  const known = Object.hasOwn(PAGES, path);
  return { page_location: `${origin}${known ? path : "/other"}`, page_title: known ? PAGES[path] : "Outra" };
}

/** Name of a setting in settings_save, from its key in schema.ts. */
export function settingName(key: string): EventParams<"settings_save">["setting"] | null {
  const name = key.replace(/^BYD_/, "").toLowerCase();
  return EVENTS.settings_save.setting.find((s) => s === name) ?? null;
}
