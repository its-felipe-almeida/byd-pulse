import type { Analytics } from "firebase/analytics";
import { FIREBASE, missingFirebase } from "./config";
import { clean, cleanPage, type EventName, type EventParams } from "./events";

/** Without the four values there is no Analytics, no question about it and no request to Google. */
export const ANALYTICS = missingFirebase().length === 0;

/**
 * localStorage key with this browser's answer: "2" yes, "0" no, nothing while not answered. "1" was a yes given when no
 * code of the person was sent, so it does not count any more and the question is asked again.
 */
const CONSENT_KEY = "byd-analytics";
const CHANGED = "byd-analytics-changed";
/** sessionStorage: set by the login page, counted by the page that opens next. */
const LOGIN_KEY = "byd-login-done";

export type Consent = "granted" | "denied" | "unknown";

export function consent(): Consent {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return v === "2" ? "granted" : v === "0" ? "denied" : "unknown";
  } catch {
    return "denied"; // the answer could not be kept, so there is no point in asking
  }
}

export function onConsentChange(cb: () => void): () => void {
  window.addEventListener(CHANGED, cb);
  window.addEventListener("storage", cb); // answered in another tab
  return () => {
    window.removeEventListener(CHANGED, cb);
    window.removeEventListener("storage", cb);
  };
}

type Sdk = typeof import("firebase/analytics");
let started: Promise<{ sdk: Sdk; analytics: Analytics } | null> | null = null;

/**
 * The person's code (see person.ts), or nothing on the login page and when it does not arrive in time. Kept only in
 * Google's script: signing in and out reloads the page, so it never passes to the next person.
 */
async function personCode(): Promise<string | undefined> {
  if (location.pathname === "/login") return undefined;
  try {
    const r = await fetch("/api/me", { cache: "no-store", signal: AbortSignal.timeout(5_000) });
    const code = r.ok ? ((await r.json()) as { analyticsCode?: unknown }).analyticsCode : undefined;
    return typeof code === "string" && /^[a-f0-9]{12}$/.test(code) ? code : undefined;
  } catch {
    return undefined;
  }
}

/** Downloads and starts Firebase the first time it is needed, always after consent. */
function start() {
  started ??= (async () => {
    const [{ initializeApp }, sdk, code] = await Promise.all([import("firebase/app"), import("firebase/analytics"), personCode()]);
    if (!(await sdk.isSupported())) return null;
    sdk.setConsent({ analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" });
    sdk.setDefaultEventParameters(page());
    const analytics = sdk.initializeAnalytics(initializeApp(FIREBASE), {
      config: {
        send_page_view: false, // sent by trackPage(), with a clean address
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
        ...(code ? { user_id: code } : {}),
        ...(process.env.NODE_ENV === "development" ? { debug_mode: true } : {}),
      },
    });
    return { sdk, analytics };
  })().catch(() => null); // blocked by an extension or offline: the dashboard goes on without it
  return started;
}

/** Page of the last trackPage(), as the referrer of the next one. */
let previous = "";
let current = "";

/** Sent with every event, including those Google's script makes by itself, instead of the real address and title. */
function page() {
  return { ...cleanPage(location.origin, location.pathname), page_referrer: previous || location.origin };
}

function send(name: string, params: Record<string, string>) {
  if (!ANALYTICS || typeof window === "undefined" || consent() !== "granted") return;
  const at = page(); // now, not when Firebase is ready
  void start().then((s) => {
    if (!s || consent() !== "granted") return;
    s.sdk.logEvent(s.analytics, name as string, { ...params, ...at });
  });
}

/** Counts something the person did. Does nothing without consent. Never throws. */
export function track<N extends EventName>(name: N, ...[params]: keyof EventParams<N> extends never ? [] : [EventParams<N>]): void {
  const event = clean(name, params);
  if (event) send(event.name, event.params);
}

/** Counts the page being shown, once per change of page. */
export function trackPage(): void {
  if (!ANALYTICS || consent() !== "granted") return;
  const { page_location } = cleanPage(location.origin, location.pathname);
  if (page_location === current) return;
  previous = current;
  current = page_location;
  const at = page();
  void start().then((s) => s?.sdk.setDefaultEventParameters(at));
  send("page_view", {});
  try {
    const login = sessionStorage.getItem(LOGIN_KEY) === "1";
    sessionStorage.removeItem(LOGIN_KEY);
    if (login) track("login", { method: "byd" });
  } catch {}
}

/** The login page reloads the app right away, so its event is left for the next page. */
export function noteLogin(): void {
  if (!ANALYTICS || consent() !== "granted") return;
  try {
    sessionStorage.setItem(LOGIN_KEY, "1");
  } catch {}
}

/** Saves the answer and tells every open page (see applyConsent). */
export function setConsent(yes: boolean): void {
  try {
    localStorage.setItem(CONSENT_KEY, yes ? "2" : "0");
  } catch {}
  if (!yes) forget();
  window.dispatchEvent(new Event(CHANGED));
}

/** Follows the answer in this tab, also when it was given in another one. Only for a real answer: a "no" stops Analytics. */
export function applyConsent(yes: boolean): void {
  if (!ANALYTICS) return;
  // Google's own switch: its script reads it before each event, even if it is still being downloaded.
  (window as unknown as Record<string, unknown>)[`ga-disable-${FIREBASE.measurementId}`] = !yes;
  if (yes) return;
  current = previous = "";
  if (started) forget(); // the answer came from another tab, and this one had Google's script running
}

/**
 * Whether Analytics is running in this tab: "running" only when Google's script answers for this measurement ID,
 * "off" without consent, "blocked" when it did not start in time (an extension, the network or a wrong value),
 * "unsent" when it runs but the address that receives the events cannot be reached, as with Brave's Shields.
 */
export async function browserState(): Promise<"off" | "running" | "unsent" | "blocked"> {
  if (!ANALYTICS || consent() !== "granted") return "off";
  const answer = start().then(async (s) => !!s && !!(await s.sdk.getGoogleAnalyticsClientId(s.analytics)));
  const late = new Promise<false>((r) => setTimeout(() => r(false), 10_000));
  const running = await Promise.race([answer, late]).catch(() => false);
  if (consent() !== "granted") return "off";
  if (!running) return "blocked";
  return (await canSend()) ? "running" : "unsent";
}

/** Whether a request to where the events go leaves this browser. It has no event, no ID and no cookies, so nothing is counted. */
async function canSend(): Promise<boolean> {
  try {
    await fetch("https://www.google-analytics.com/g/collect", { mode: "no-cors", credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(8_000) });
    return true;
  } catch {
    return false;
  }
}

/** Erases Google's cookies and the installation id that Firebase keeps. */
function forget() {
  const parts = location.hostname.split(".");
  const domains = ["", ...parts.map((_, i) => `; domain=${parts.slice(i).join(".")}`)];
  for (const cookie of document.cookie.split("; ")) {
    const name = cookie.split("=")[0];
    if (/^_ga(_|$)/.test(name)) for (const d of domains) document.cookie = `${name}=; path=/; max-age=0${d}`;
  }
  for (const db of ["firebase-installations-database", "firebase-heartbeat-database"]) empty(db);
}

/**
 * Empties a database of Firebase. It is not deleted: Firebase keeps it open, and a deletion waits for every tab to
 * close it, while holding back whoever tries to open it in the meantime.
 */
function empty(name: string) {
  try {
    const open = indexedDB.open(name);
    open.onupgradeneeded = () => open.transaction?.abort(); // it did not exist: leave it so
    open.onsuccess = () => {
      const db = open.result;
      const stores = [...db.objectStoreNames];
      if (stores.length) {
        const tx = db.transaction(stores, "readwrite");
        for (const s of stores) tx.objectStore(s).clear();
      }
      db.close();
    };
  } catch {}
}
