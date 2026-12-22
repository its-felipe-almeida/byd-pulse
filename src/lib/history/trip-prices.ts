import "server-only";
import { existsSync, readFileSync } from "node:fs";
import { writePrivate } from "@/lib/security/files";
import { prepareUserDir, userFile, userState, type UserId } from "@/lib/users/registry";

/**
 * Prices per kWh that a person set on single trips, per car. Trips are recomputed from the readings on every
 * request, so a price is keyed by the odometer where the trip ended: it never changes when the start or end time
 * of a trip is re-estimated, and two trips can't end on the same km.
 */
export type TripPrices = Record<string, number>;

const MAX_PRICES = 20_000;
export const MAX_PRICE = 100;

function pricesFile(uid: UserId, vin: string): string {
  return userFile(uid, "history", `${vin.replace(/[^A-Za-z0-9]/g, "")}.trip-prices.json`);
}

export function tripKey(endOdoKm: number | null): string | null {
  return endOdoKm === null || !Number.isFinite(endOdoKm) ? null : `odo:${Math.round(endOdoKm * 10) / 10}`;
}

export function readTripPrices(uid: UserId, vin: string): TripPrices {
  const memory = userState(uid, "tripPrices", () => new Map<string, TripPrices>());
  const hit = memory.get(vin);
  if (hit) return hit;
  const file = pricesFile(uid, vin);
  let prices: TripPrices = {};
  if (existsSync(/*turbopackIgnore: true*/ file)) {
    try {
      const raw = JSON.parse(readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as unknown;
      if (raw && typeof raw === "object") {
        for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
          if (/^odo:\d+(\.\d)?$/.test(k) && typeof v === "number" && v >= 0 && v <= MAX_PRICE) prices[k] = v;
        }
      }
    } catch {
      prices = {};
    }
  }
  memory.set(vin, prices);
  return prices;
}

/** Sets (a number, 0 included) or clears (null) the price of one trip. */
export function setTripPrice(uid: UserId, vin: string, key: string, price: number | null): TripPrices {
  const prices = { ...readTripPrices(uid, vin) };
  if (price === null) delete prices[key];
  else {
    if (!(key in prices) && Object.keys(prices).length >= MAX_PRICES) throw new Error("Demasiados preços guardados");
    prices[key] = price;
  }
  prepareUserDir(uid, "history");
  writePrivate(pricesFile(uid, vin), JSON.stringify(prices, null, 2));
  userState(uid, "tripPrices", () => new Map<string, TripPrices>()).set(vin, prices);
  return prices;
}

/** "0,15", "0.15", 0.15 → 0.15; "" or null → null (clear). Anything else is refused. */
export function parsePrice(v: unknown): { ok: number | null } | { error: string } {
  if (v === null || (typeof v === "string" && v.trim() === "")) return { ok: null };
  const n = typeof v === "number" ? v : typeof v === "string" && /^\s*\d{1,3}([.,]\d{1,4})?\s*$/.test(v) ? Number(v.trim().replace(",", ".")) : NaN;
  if (!Number.isFinite(n) || n < 0 || n > MAX_PRICE) return { error: `Preço inválido: usa um valor entre 0 e ${MAX_PRICE}, por exemplo 0,15` };
  return { ok: Math.round(n * 10_000) / 10_000 };
}
