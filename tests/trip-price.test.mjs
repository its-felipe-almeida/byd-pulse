import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { fakeByd } from "./fake-byd.mjs";
import { startApp, users, workspace } from "./helpers.mjs";

// One trip of 14 km that used 3 % of a 60 kWh battery (1,8 kWh), saved before the dashboard starts reading.
const ANA = "ana@exemplo.pt", CAR = "LGXAAAAAAAAAAAAA1";
const accounts = { [ANA]: { password: "pass.ana", cars: { [CAR]: { soc: 41, lat: 38.1, marker: "M" } } } };
let dir, byd, app, ana, file;

before(async () => {
  dir = workspace();
  byd = await fakeByd(accounts, dir);
  app = await startApp(dir, byd, { BYD_USERNAME: ANA, BYD_PRICE_KWH: "0.20", BYD_BATTERY_KWH: "60", BYD_COLLECTOR: "0", BYD_MQTT: "0" });
  ana = (await app.login(ANA, "pass.ana")).cookie;
  const id = users(dir).users[0].id;
  const folder = path.join(dir, "data/users", id, "history");
  mkdirSync(folder, { recursive: true });
  const t0 = Date.now() - 2 * 86_400_000;
  const r = (min, odoKm, soc, speed) => JSON.stringify({ t: t0 + min * 60_000, src: "poll", soc, rangeKm: 300, odoKm, speed, charging: false, chargePowerKw: null, lat: null, lon: null, gpsT: null });
  writeFileSync(path.join(folder, `${CAR}.jsonl`), [r(0, 1000, 80, 0), r(5, 1004, 79, 40), r(10, 1009, 78, 60), r(15, 1014, 77, 0)].join("\n") + "\n");
  file = path.join(folder, `${CAR}.trip-prices.json`);
});
after(async () => {
  await app?.stop();
  byd?.close();
});

const trip = async () => {
  const r = await app.request(`/api/history/${CAR}`, { cookie: ana });
  assert.equal(r.status, 200, r.text);
  const t = r.json.trips.find((x) => x.endOdoKm === 1014);
  assert.ok(t, "the saved trip is found");
  return { t, totals: r.json.totals };
};
const put = (body) => app.request(`/api/history/${CAR}/trip-price`, { method: "PUT", cookie: ana, body });

test("without its own price a trip uses the one in Definições", async () => {
  const { t, totals } = await trip();
  assert.equal(t.key, "odo:1014");
  assert.equal(t.ownPrice, false);
  assert.equal(t.priceKwh, 0.2);
  assert.equal(t.cost, 0.36);
  assert.equal(totals.cost, 0.36);
});

test("a trip's own price wins, with a decimal comma", async () => {
  assert.equal((await put({ key: "odo:1014", price: "0,10" })).status, 200);
  const { t, totals } = await trip();
  assert.equal(t.ownPrice, true);
  assert.equal(t.priceKwh, 0.1);
  assert.equal(t.cost, 0.18);
  assert.equal(totals.cost, 0.18, "the totals follow the trips' prices");
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { "odo:1014": 0.1 });
});

test("0 is a price (free charging), not the same as empty", async () => {
  assert.equal((await put({ key: "odo:1014", price: 0 })).status, 200);
  const { t, totals } = await trip();
  assert.equal(t.ownPrice, true);
  assert.equal(t.priceKwh, 0);
  assert.equal(t.cost, 0);
  assert.equal(totals.cost, 0);
});

test("clearing goes back to the default", async () => {
  assert.equal((await put({ key: "odo:1014", price: "" })).status, 200);
  const { t } = await trip();
  assert.equal(t.ownPrice, false);
  assert.equal(t.cost, 0.36);
  assert.ok(existsSync(file));
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), {});
});

test("bad input, another car or no session are refused", async () => {
  for (const body of [{ key: "odo:1014", price: "abc" }, { key: "odo:1014", price: -1 }, { key: "odo:1014", price: 1000 }, { key: "../x", price: 1 }, { key: "odo:1014" }]) {
    assert.equal((await put(body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await app.request(`/api/history/LGXBBBBBBBBBBBBB2/trip-price`, { method: "PUT", cookie: ana, body: { key: "odo:1", price: 1 } })).status, 404);
  assert.equal((await app.request(`/api/history/${CAR}/trip-price`, { method: "PUT", body: { key: "odo:1", price: 1 } })).status, 401);
});

test("the default price in Definições takes only plain numbers", async () => {
  for (const v of ["1e-1", "-0.1", "0x1", "abc", "Infinity", " 0,2 x"]) {
    const r = await app.request("/api/settings", { method: "PUT", cookie: ana, body: { changes: { BYD_PRICE_KWH: v } } });
    assert.equal(r.status, 400, v);
  }
  const ok = await app.request("/api/settings", { method: "PUT", cookie: ana, body: { changes: { BYD_PRICE_KWH: "0,25" } } });
  assert.equal(ok.status, 200, ok.text);
  const { t } = await trip();
  assert.equal(t.priceKwh, 0.25);
});
