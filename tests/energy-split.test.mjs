/** The "Where the energy went" card only exists when BYD sends the split. */
import assert from "node:assert/strict";
import test from "node:test";
import { energySplit } from "../src/lib/energy-split.ts";

const near = (parts) => ({ nearestEnergyConsumption: { avgEvConsumption: "13.1", ...parts } });

test("the split BYD sends is read as numbers", () => {
  assert.deepEqual(energySplit(near({ driveDistribution: "86", airDistribution: "9", electDistribution: "3", otherDistribution: "2" })), { drive: 86, climate: 9, electronics: 3, other: 2 });
});

test("one part is enough, and the missing ones count as zero", () => {
  assert.deepEqual(energySplit(near({ driveDistribution: "100", airDistribution: "--" })), { drive: 100, climate: 0, electronics: 0, other: 0 });
});

test("no answer, no split, dashes or only zeros give nothing to show", () => {
  const empty = [null, {}, { nearestEnergyConsumption: null }, near({}), near({ driveDistribution: "--", airDistribution: "" }), near({ driveDistribution: "0", airDistribution: 0, electDistribution: "0", otherDistribution: "0.0" })];
  for (const energy of empty) assert.equal(energySplit(energy), null, JSON.stringify(energy));
});
