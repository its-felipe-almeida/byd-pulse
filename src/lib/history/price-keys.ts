/** The prices per kWh set on single trips or charges, by key. trip-prices.ts reads and saves them. */
export type Prices = Record<string, number>;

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
