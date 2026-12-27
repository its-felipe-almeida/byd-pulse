/** Where each charge took place: only positions the car really gave while it was parked there. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { detectCharges } from "../src/lib/history/analytics.ts";

const s = (min, odoKm, soc, { charging = false, speed = 0, lat = null } = {}) =>
  ({ t: 1_700_000_000_000 + min * 60_000, src: "poll", soc, rangeKm: soc * 3, odoKm, speed, charging, chargePowerKw: null, lat, lon: lat === null ? null : -9 });
const on = { charging: true };
const place = (snaps) => {
  const [c, ...rest] = detectCharges(snaps, 60, null);
  assert.equal(rest.length, 0);
  return [c.lat, c.placeApprox];
};

test("a position read in the middle of the charge is used, and is exact", () => {
  assert.deepEqual(place([s(0, 100, 50, { lat: 1 }), s(10, 100, 51, on), s(20, 100, 55, { ...on, lat: 2 }), s(30, 100, 60, on)]), [2, false]);
});

test("without one, the closest parked reading with the same odometer, marked approximate", () => {
  const charge = [s(100, 100, 50, on), s(130, 100, 60, on)];
  assert.deepEqual(place([s(0, 100, 50, { lat: 1 }), s(50, 100, 50), ...charge, s(140, 100, 60), s(150, 100, 60, { lat: 3 })]), [3, true]);
  assert.deepEqual(place([s(90, 100, 50, { lat: 1 }), ...charge, s(140, 100, 60), s(200, 100, 60, { lat: 3 })]), [1, true]);
});

test("a position from another odometer, or taken while driving, is never used", () => {
  assert.deepEqual(
    place([s(0, 90, 55, { lat: 1 }), s(40, 100, 50, { speed: 30, lat: 2 }), s(50, 100, 50), s(60, 100, 50, on), s(90, 100, 60, on), s(100, 101, 60, { lat: 3 })]),
    [null, false],
  );
});
