import type { Json } from "./byd/types";
import { num } from "./format.ts";

export type EnergySplit = { drive: number; climate: number; electronics: number; other: number };

/** Where the energy of the last 50 km went, or null when BYD doesn't send it or sends only zeros. */
export function energySplit(energy: Json | null): EnergySplit | null {
  const near = (energy?.nearestEnergyConsumption ?? {}) as Json;
  const part = (value: unknown) => Math.max(0, num(value) ?? 0);
  const split = {
    drive: part(near.driveDistribution),
    climate: part(near.airDistribution),
    electronics: part(near.electDistribution),
    other: part(near.otherDistribution),
  };
  return split.drive + split.climate + split.electronics + split.other > 0 ? split : null;
}
