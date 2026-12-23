import assert from "node:assert/strict";
import { test } from "node:test";
import { detectCharges, detectTrips, normalize } from "../src/lib/history/analytics.ts";

const T0 = Date.UTC(2026, 11, 22, 19, 0);
const snap = (min, soc, odoKm, extra = {}) => ({ t: T0 + min * 60_000, src: "poll", soc, rangeKm: soc * 3, odoKm, speed: 0, charging: false, chargePowerKw: null, ...extra });
const empty = (min) => snap(min, 0, null, { rangeKm: 0 });

test("a reply with everything at 0 is no reading: no energy used, no charge, no cut in the trip", () => {
  const saved = [snap(0, 68, 281), snap(5, 68, 282, { speed: 8 }), empty(10), snap(15, 67, 285, { speed: 20 }), snap(20, 66, 287), snap(60, 66, 287)];
  const without = saved.filter((s) => s.soc !== 0);
  const snaps = normalize(saved);
  assert.deepEqual(snaps, normalize(without));
  assert.equal(detectCharges(snaps, 60, 0.2).length, 0);
  const trips = detectTrips(snaps, 100, null);
  assert.equal(trips.length, 1);
  assert.equal(trips[0].km, 6);
  assert.equal(trips[0].kwh, 2);
  assert.equal(saved[2].soc, 0, "the saved reading stays as it was");
});

test("a battery that is really at 0 % is kept", () => {
  assert.deepEqual(normalize([snap(0, 3, 500), snap(30, 0, 510, { rangeKm: 0 }), snap(60, 6, 510)]).map((s) => s.soc), [3, 0, 6]);
});
