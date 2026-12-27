import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { newestFix } from "../src/lib/history/analytics.ts";
import { fakeByd } from "./fake-byd.mjs";
import { startApp, until, workspace } from "./helpers.mjs";

const ANA = "ana@exemplo.pt", CAR = "LGXAAAAAAAAAAAAA1", NEW = "LGXNNNNNNNNNNNNN2";
const cars = {
  [CAR]: { soc: 41, lat: 38.11111, marker: "A" },
  [NEW]: { soc: 50, lat: 1, marker: "N", noGps: true },
};
let dir, byd, app, cookie;
before(async () => {
  dir = workspace();
  byd = await fakeByd({ [ANA]: { password: "pass.ana", cars } }, dir);
  app = await startApp(dir, byd, { BYD_USERNAME: ANA, BYD_POLL_MINUTES: "0" });
  cookie = (await app.login(ANA, "pass.ana")).cookie;
});
after(async () => {
  await app?.stop();
  byd?.close();
});
const get = async (vin, q) => (await app.request(`/api/vehicles/${vin}?${q}`, { cookie })).json;

test("the newest position wins, by the time the GPS took it", () => {
  const s = (t, lat, gpsT = null) => ({ t, lat, lon: lat === null ? null : -9, gpsT });
  assert.equal(newestFix([s(1, null)], [null]), null);
  assert.deepEqual(newestFix([s(10, 1), s(20, 2, 15), s(30, null)], [null]), { lat: 2, lon: -9, t: 15 });
  assert.deepEqual(newestFix([s(10, 1)], [s(40, 3)]), { lat: 3, lon: -9, t: 40 });
});

test("a reading without a position brings the last one stored, and its time, without more requests to the car", async () => {
  const first = await get(CAR, "refresh=1");
  assert.equal(first.gps.latitude, 38.11111);
  assert.equal(first.lastGps, undefined, "a current position needs no old one");
  const taken = first.gps.gpsTimeStamp * 1000;

  cars[CAR].noGps = true;
  const read = await get(CAR, "refresh=1");
  assert.equal(read.gps, null);
  assert.deepEqual([read.lastGps.lat, read.lastGps.lon], [38.11111, -9.1]);
  assert.ok(Math.abs(read.lastGps.t - taken) < 60_000);

  const asked = byd.log.requests.length;
  assert.deepEqual((await get(CAR, "peek=1")).lastGps, read.lastGps);
  assert.equal(byd.log.requests.length, asked);
});

test("a position that came only by MQTT counts too", async () => {
  const at = Math.floor(Date.now() / 1000) + 5;
  await until(() => byd.connected(ANA), "MQTT");
  byd.send(ANA, { event: "remoteControl", vin: CAR, data: { respondData: { res: 2, data: { latitude: 39.5, longitude: -8.5, gpsTimeStamp: at } } } });
  await until(async () => (await get(CAR, "peek=1")).lastGps.lat === 39.5, "posição por MQTT");
  assert.equal((await get(CAR, "peek=1")).lastGps.t, at * 1000);
});

test("a car that never had a position gets none, not another car's", async () => {
  const r = await get(NEW, "refresh=1");
  assert.equal(r.lastGps, null);
});
