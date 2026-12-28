import "server-only";
import { existsSync, readFileSync } from "node:fs";
import { writePrivate } from "@/lib/security/files";
import { prepareUserDir, userFile, userState, type UserId } from "@/lib/users/registry";
import { pair, type Pair } from "@/lib/i18n/lang";
import { Failure } from "@/lib/i18n/message";

/**
 * Prices per kWh that a person set on single trips and on single charges, per car, in one file for each. Both are
 * recomputed from the readings on every request, so a trip's price is keyed by the odometer where the trip ended: it
 * never changes when the start or end time of a trip is re-estimated, and two trips can't end on the same km.
 * The car doesn't move between charges, so a charge's price is keyed by when it started: see matchChargePrices().
 */
export type Prices = Record<string, number>;
export type PriceKind = "trip" | "charge";

const KINDS = {
  trip: { state: "tripPrices", file: "trip-prices", key: /^odo:\d{1,7}(\.\d)?$/ },
  charge: { state: "chargePrices", file: "charge-prices", key: /^at:\d{13}$/ },
} as const;

export const isPriceKey = (kind: PriceKind, key: unknown): key is string => typeof key === "string" && KINDS[kind].key.test(key);

const MAX_PRICES = 20_000;
export const MAX_PRICE = 100;

function pricesFile(kind: PriceKind, uid: UserId, vin: string): string {
  return userFile(uid, "history", `${vin.replace(/[^A-Za-z0-9]/g, "")}.${KINDS[kind].file}.json`);
}

export function tripKey(endOdoKm: number | null): string | null {
  return endOdoKm === null || !Number.isFinite(endOdoKm) ? null : `odo:${Math.round(endOdoKm * 10) / 10}`;
}

/** A start re-estimated by the next reading moves less than this. */
const START_SLACK_MS = 60_000;

/**
 * The saved price key of each charge, by the charge's start. A price belongs to the charge that was going on at its
 * time, so it is kept when a charge's start is re-estimated or two charges turn out to be one. When one charge ends
 * on the reading where the next starts, the price is of the one that starts there. `charges` in order of time.
 */
export function matchChargePrices(charges: { start: number; end: number; key: string }[], prices: Prices): Map<number, string> {
  const out = new Map<number, string>();
  for (const key of Object.keys(prices).sort()) {
    const t = Number(key.slice(3));
    const c = charges.findLast((x) => t >= x.start - START_SLACK_MS && t <= x.end);
    if (c && (!out.has(c.start) || key === c.key)) out.set(c.start, key);
  }
  return out;
}

export function readPrices(kind: PriceKind, uid: UserId, vin: string): Prices {
  const memory = userState(uid, KINDS[kind].state, () => new Map<string, Prices>());
  const hit = memory.get(vin);
  if (hit) return hit;
  const file = pricesFile(kind, uid, vin);
  let prices: Prices = {};
  if (existsSync(/*turbopackIgnore: true*/ file)) {
    try {
      const raw = JSON.parse(readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as unknown;
      if (raw && typeof raw === "object") {
        for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
          if (isPriceKey(kind, k) && typeof v === "number" && v >= 0 && v <= MAX_PRICE) prices[k] = v;
        }
      }
    } catch {
      prices = {};
    }
  }
  memory.set(vin, prices);
  return prices;
}

/** Sets (a number, 0 included) or clears (null) the price of one trip or charge. */
export function setPrice(kind: PriceKind, uid: UserId, vin: string, key: string, price: number | null): Prices {
  const prices = { ...readPrices(kind, uid, vin) };
  if (price === null) delete prices[key];
  else {
    if (!(key in prices) && Object.keys(prices).length >= MAX_PRICES) throw new Failure(pair("Too many saved prices", "Demasiados preços guardados"));
    prices[key] = price;
  }
  prepareUserDir(uid, "history");
  writePrivate(pricesFile(kind, uid, vin), JSON.stringify(prices, null, 2));
  userState(uid, KINDS[kind].state, () => new Map<string, Prices>()).set(vin, prices);
  return prices;
}

/** "0,15", "0.15", 0.15 → 0.15; "" or null → null (clear). Anything else is refused. */
export function parsePrice(v: unknown): { ok: number | null } | { error: Pair } {
  if (v === null || (typeof v === "string" && v.trim() === "")) return { ok: null };
  const n = typeof v === "number" ? v : typeof v === "string" && /^\s*\d{1,3}([.,]\d{1,4})?\s*$/.test(v) ? Number(v.trim().replace(",", ".")) : NaN;
  if (!Number.isFinite(n) || n < 0 || n > MAX_PRICE) return { error: pair(`Invalid price: use a value between 0 and ${MAX_PRICE}, for example 0.15`, `Preço inválido: usa um valor entre 0 e ${MAX_PRICE}, por exemplo 0,15`) };
  return { ok: Math.round(n * 10_000) / 10_000 };
}
