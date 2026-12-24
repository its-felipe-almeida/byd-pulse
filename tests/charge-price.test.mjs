import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { fakeByd } from "./fake-byd.mjs";
import { startApp, users, workspace } from "./helpers.mjs";

// Saved before the dashboard starts reading, on a 60 kWh battery: a charge of 5 % with the car's range at both ends,
// a trip of 14 km, and a charge of 10 % where the car never told its range at the start.
const ANA = "ana@exemplo.pt", CAR = "LGXAAAAAAAAAAAAA1";
const accounts = { [ANA]: { password: "pass.ana", cars: { [CAR]: { soc: 41, lat: 38.1, marker: "M" } } } };
const t0 = Date.now() - 2 * 86_400_000;
const at = (min) => t0 + min * 60_000;
const reading = (min, odoKm, soc, rangeKm, charging = false, speed = 0) =>
  JSON.stringify({ t: at(min), src: "poll", soc, rangeKm, odoKm, speed, charging, chargePowerKw: charging ? 2 : null, lat: null, lon: null, gpsT: null });
let dir, byd, app, ana, folder, file;

before(async () => {
  dir = workspace();
  byd = await fakeByd(accounts, dir);
  app = await startApp(dir, byd, { BYD_USERNAME: ANA, BYD_PRICE_KWH: "0.20", BYD_BATTERY_KWH: "60", BYD_COLLECTOR: "0", BYD_MQTT: "0" });
  ana = (await app.login(ANA, "pass.ana")).cookie;
  folder = path.join(dir, "data/users", users(dir).users[0].id, "history");
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    path.join(folder, `${CAR}.jsonl`),
    [
      reading(0, 1000, 56, 173),
      reading(30, 1000, 57, 179, true),
      reading(60, 1000, 60, 188, true),
      reading(80, 1000, 61, 190),
      reading(100, 1004, 60, 187, false, 40),
      reading(105, 1009, 59, 184, false, 60),
      reading(110, 1014, 58, null),
      reading(200, 1014, 58, null, true),
      reading(260, 1014, 68, 204, true),
      reading(270, 1014, 68, 204),
    ].join("\n") + "\n",
  );
  file = path.join(folder, `${CAR}.charge-prices.json`);
});
after(async () => {
  await app?.stop();
  byd?.close();
});

const report = async () => {
  const r = await app.request(`/api/history/${CAR}`, { cookie: ana });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.charges.length, 2);
  assert.equal(r.json.trips.length, 1);
  const [second, first] = r.json.charges;
  return { first, second, trip: r.json.trips[0], totals: r.json.totals };
};
const put = (body, route = "charge-price") => app.request(`/api/history/${CAR}/${route}`, { method: "PUT", cookie: ana, body });
const KEY = `at:${at(30)}`;

test("km added: the car's range at the end minus at the start, or an estimate marked as such", async () => {
  const { first, second } = await report();
  assert.equal(first.kmAdded, 17);
  assert.equal(first.kmEstimated, false);
  // 10 % at the 3 km per 1 % the car showed at the end (204 km with 68 %).
  assert.equal(second.kmAdded, 30);
  assert.equal(second.kmEstimated, true);
});

test("without its own price a charge uses the one in Definições", async () => {
  const { first } = await report();
  assert.equal(first.key, KEY);
  assert.equal(first.ownPrice, false);
  assert.equal(first.priceKwh, 0.2);
  assert.equal(first.kwh, 3);
  assert.equal(first.cost, 0.6);
});

test("the power of the last charge is the same whatever the period shown", async () => {
  for (const period of ["", "?period=m:2020-01"]) {
    const r = await app.request(`/api/history/${CAR}${period}`, { cookie: ana });
    assert.equal(r.json.lastChargeKw, 2, period);
    if (period) assert.equal(r.json.charges.length, 0);
  }
});

test("a charge's own price changes only that charge", async () => {
  const before = await report();
  assert.equal((await put({ key: KEY, price: "0,10" })).status, 200);
  const { first, second, trip, totals } = await report();
  assert.equal(first.ownPrice, true);
  assert.equal(first.priceKwh, 0.1);
  assert.equal(first.cost, 0.3);
  assert.deepEqual(second, before.second);
  assert.deepEqual(trip, before.trip);
  assert.deepEqual(totals, before.totals);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { [KEY]: 0.1 });
});

test("and a trip's price does not change the charges", async () => {
  const before = await report();
  assert.equal((await put({ key: before.trip.key, price: 0.5 }, "trip-price")).status, 200);
  const now = await report();
  assert.equal(now.trip.priceKwh, 0.5);
  assert.deepEqual([now.first, now.second], [before.first, before.second]);
});

test("0 is a price (free charging), and clearing goes back to the default", async () => {
  assert.equal((await put({ key: KEY, price: 0 })).status, 200);
  let { first } = await report();
  assert.equal(first.ownPrice, true);
  assert.equal(first.cost, 0);
  assert.equal((await put({ key: KEY, price: null })).status, 200);
  ({ first } = await report());
  assert.equal(first.ownPrice, false);
  assert.equal(first.cost, 0.6);
  assert.ok(existsSync(file));
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), {});
});

test("bad input, another car or no session are refused", async () => {
  for (const body of [{ key: KEY, price: "abc" }, { key: KEY, price: -1 }, { key: KEY, price: 1000 }, { key: "odo:1014", price: 1 }, { key: "../x", price: 1 }, { key: KEY }]) {
    assert.equal((await put(body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await app.request(`/api/history/LGXBBBBBBBBBBBBB2/charge-price`, { method: "PUT", cookie: ana, body: { key: KEY, price: 1 } })).status, 404);
  assert.equal((await app.request(`/api/history/${CAR}/charge-price`, { method: "PUT", body: { key: KEY, price: 1 } })).status, 401);
});
