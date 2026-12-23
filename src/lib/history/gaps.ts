/**
 * What the history may conclude from two readings with Modo Viagem on between them. Pure calculation:
 * the server keeps the intervals in travel.ts. See docs/historico.md, "Modo Viagem".
 */

/** One time Modo Viagem was on. */
export interface TravelInterval {
  from: number;
  /** null while it is still on. */
  to: number | null;
  /** Per car, what the first reading after it said: equal to the one before, the car did nothing meanwhile. */
  seen?: Record<string, { soc: number; odoKm: number }>;
}

/** Shorter than this it hides no more than the usual 30 minutes between two readings of a parked car. */
const HIDDEN_MS = 30 * 60_000;

interface Reading {
  t: number;
  soc: number | null;
  odoKm: number | null;
}

/** True when Modo Viagem hid what the car did between these two readings: several trips and charges can be in there. */
export type Hidden = (before: Reading, after: Reading) => boolean;

export function hiddenBy(intervals: TravelInterval[], vin: string): Hidden {
  return (a, b) =>
    intervals.some((i) => {
      if (Math.min(i.to ?? Infinity, b.t) - Math.max(i.from, a.t) <= HIDDEN_MS) return false;
      const seen = i.seen?.[vin];
      return !(seen && seen.soc === a.soc && seen.odoKm === a.odoKm);
    });
}
