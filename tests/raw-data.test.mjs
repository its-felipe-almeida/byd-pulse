import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SHOWN, visibleEvent, visibleOverview, visibleReading, visibleVehicles } from "../src/lib/byd/visible.ts";
import { isLocationReply } from "../src/lib/live/location.ts";
import { bydMinutesLeft, chargeLimit, chargeStatus } from "../src/lib/format.ts";
import { sampleOverview } from "./sample-car.mjs";

const read = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
const pages = ["components/dashboard.tsx", "components/hero.tsx", "components/charge-eta.tsx", "components/nav.tsx", "lib/format.ts"].map(read).join("\n");
const full = () => {
  const d = sampleOverview("VIN");
  Object.assign(d.realtime, { secretField: "BRUTO" });
  Object.assign(d.charging, { secretField: "BRUTO", smart: { evSocLimit: 80, other: "BRUTO" } });
  Object.assign(d.gps, { secretField: "BRUTO" });
  d.vehicle = { ...d.vehicle, secretField: "BRUTO" };
  return d;
};

test("the administrator gets every field, other people only what the cards show", () => {
  const all = visibleOverview(true, full());
  assert.deepEqual(all, { ...full(), fetchedAt: all.fetchedAt, realtime: all.realtime, gps: all.gps, energy: all.energy, charging: all.charging, notifications: all.notifications, allData: true });
  assert.match(JSON.stringify(all), /BRUTO/);
  const some = visibleOverview(false, full());
  assert.equal(some.allData, undefined);
  assert.doesNotMatch(JSON.stringify(some), /BRUTO|selfGraph|autoModelGraph/);
  assert.equal(chargeLimit(some.realtime, some.charging), 80);
  assert.equal(chargeStatus(some.realtime, some.charging), "charging");
  assert.equal(bydMinutesLeft(some.realtime, some.charging), 95);
  assert.doesNotMatch(JSON.stringify(visibleVehicles(false, [full().vehicle])), /BRUTO/);
});

test("sections BYD did not send stay empty", () => {
  const none = { ...full(), realtime: null, gps: null, energy: null, charging: null, maintenance: null, notifications: null };
  const r = visibleOverview(false, none);
  for (const k of ["realtime", "gps", "energy", "charging", "maintenance", "notifications"]) assert.equal(r[k], null, k);
});

test("a live event does not bring the other fields back", () => {
  const ev = { patch: { realtime: { elecPercent: 50, secretField: "BRUTO" } } };
  assert.deepEqual(visibleEvent(false, ev).patch, { realtime: { elecPercent: 50 } });
  assert.equal(visibleEvent(true, ev), ev);
});

test("events and readings go without BYD's payload, except to the administrator", () => {
  const push = { id: 1, event: "remoteControl", changes: [], raw: { data: { respondData: { data: { latitude: 1, secretField: "BRUTO" } } } } };
  const seen = visibleEvent(false, push);
  assert.deepEqual(seen, { id: 1, event: "remoteControl", changes: [], location: true });
  assert.ok(isLocationReply(push) && isLocationReply(seen), "still called a location, not a command");
  const command = visibleEvent(false, { event: "remoteControl", changes: [], raw: { data: {} } });
  assert.equal(isLocationReply(command), false);
  assert.deepEqual(visibleReading(false, { t: 1, soc: 50, raw: { realtime: {} } }), { t: 1, soc: 50 });
  assert.equal(visibleReading(true, push), push);
});

test("every field the cards read is sent to everybody", () => {
  const sent = { rt: SHOWN.realtime, ch: SHOWN.charging, gps: SHOWN.gps, cum: SHOWN.cumulative, near: SHOWN.nearest, vehicle: SHOWN.vehicle, m: SHOWN.notifications, r: SHOWN.maintenance };
  let found = 0;
  for (const [name, keys] of Object.entries(sent)) {
    // m and r are short names used for other things outside the cards.
    const source = name === "m" || name === "r" ? read("components/dashboard.tsx") : pages;
    for (const [, field] of source.matchAll(new RegExp(`(?<![\\w.])${name}\\??\\.([a-zA-Z_]\\w*)`, "g"))) {
      if (name === "r" && !field.includes("_")) continue; // also the name of a fetch answer
      assert.ok(keys.includes(field), `${name}.${field} is read by a card and missing in SHOWN`);
      found++;
    }
  }
  assert.ok(found > 60, `only ${found} fields found`);
  // Fields named in lists (doors, tyres, seats), found through the sample car.
  const sample = sampleOverview("VIN").realtime;
  for (const key of Object.keys(sample)) if (pages.includes(`"${key}"`)) assert.ok(SHOWN.realtime.includes(key), key);
});
