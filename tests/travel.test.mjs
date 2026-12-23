/** Modo Viagem: only Atualizar contacts the car, and the time without readings leaves nothing wrong behind. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { estimateCharge } from "../src/lib/charging/estimate.ts";
import { detectCharges, detectTrips } from "../src/lib/history/analytics.ts";
import { hiddenBy } from "../src/lib/history/gaps.ts";
import { fakeByd } from "./fake-byd.mjs";
import { sleep, startApp, until, users, workspace, write } from "./helpers.mjs";

const MIN = 60_000, HOUR = 60 * MIN, T = 1_800_000_000_000, VIN = "V";
const s = (min, soc, odoKm, extra = {}) => ({ t: T + min * MIN, src: "poll", soc, odoKm, rangeKm: soc * 4, speed: 0, charging: false, chargePowerKw: null, ...extra });
const on = (from, to, seen) => [{ from: T + from * MIN, to: to === null ? null : T + to * MIN, ...(seen ? { seen: { [VIN]: seen } } : {}) }];
const trips = (snaps, i) => detectTrips(snaps, 60, 0.2, hiddenBy(i, VIN));
const charges = (snaps, i) => detectCharges(snaps, 60, 0.2, hiddenBy(i, VIN));

test("days of trips and charges are not turned into one", () => {
  const snaps = [s(0, 80, 1000), s(4 * 1440, 60, 1500), s(4 * 1440 + 30, 60, 1500)];
  assert.equal(trips(snaps, []).length, 1, "what it would be without the rule");
  assert.deepEqual(trips(snaps, on(10, 4 * 1440 - 1)), []);
  assert.deepEqual(trips(snaps, on(10, null)), [], "also while it is still on");
  const charged = [s(0, 30, 1000), s(1440, 90, 1000)];
  assert.equal(charges(charged, []).length, 1);
  assert.deepEqual(charges(charged, on(10, 1439)), []);
});

test("a trip in progress ends at the last reading before, and one after starts by itself", () => {
  const drive = { speed: 80 };
  const snaps = [s(0, 80, 1000), s(5, 79, 1005, drive), s(10, 78, 1010, drive), s(3000, 50, 1900, drive), s(3005, 49, 1906, drive), s(3010, 48, 1912), s(3040, 48, 1912)];
  const r = trips(snaps, on(12, 2999));
  assert.deepEqual(r.map((t) => t.km), [10, 12]);
  assert.equal(r[0].end, T + 10 * MIN);
  assert.equal(r[1].start, T + 3000 * MIN);
});

test("a charge does not continue across it", () => {
  const c = { charging: true, chargePowerKw: 2 };
  const r = charges([s(0, 40, 1000, c), s(60, 43, 1000, c), s(3000, 70, 1000, c), s(3060, 73, 1000, c), s(3090, 73, 1000)], on(61, 2999));
  assert.deepEqual(r.map((x) => [x.socStart, x.socEnd, x.kind]), [[40, 43, "AC"], [70, 73, "AC"]]);
});

test("Atualizar every few minutes still shows a trip, and a short time on changes nothing", () => {
  const snaps = [s(0, 80, 1000), s(10, 78, 1010, { speed: 60 }), s(25, 76, 1025)];
  assert.equal(trips(snaps, on(-60, null)).length, 1);
  assert.equal(trips([s(0, 80, 1000), s(40, 78, 1010)], on(5, 20)).length, 1);
});

test("a trip after turning it off counts when the car had not moved until then", () => {
  const snaps = [s(0, 80, 1000), s(1470, 78, 1010)];
  assert.equal(trips(snaps, on(10, 1440, { soc: 80, odoKm: 1000 })).length, 1);
  assert.equal(trips(snaps, on(10, 1440, { soc: 80, odoKm: 1005 })).length, 0);
});

test("the charge estimate ignores what came before", () => {
  const base = { soc: 60, readAt: T, powerKw: null, capacityKwh: 45, capacityKnown: true, bydMinutes: 600, limitSoc: null };
  const old = [56, 57, 58, 59].map((soc, i) => ({ t: T - (70 - i * 10) * MIN, soc, charging: true }));
  const clean = estimateCharge({ ...base, series: [] });
  assert.notDeepEqual(estimateCharge({ ...base, bydMinutes: null, series: old }), estimateCharge({ ...base, bydMinutes: null, series: [] }));
  assert.deepEqual(estimateCharge({ ...base, series: [...old, { t: T, soc: 60, charging: true, afterGap: true }] }), clean);
  assert.equal(estimateCharge({ ...base, bydMinutes: null, series: [...old, { t: T, soc: 60, charging: true, afterGap: true }] }).kind, "none");
});

const ANA = "ana@exemplo.pt", ZE = "ze@exemplo.pt", CAR = "LGXAAAAAAAAAAAAA1", CAR2 = "LGXZZZZZZZZZZZZZ9";
const accounts = {
  [ANA]: { password: "pass.ana", cars: { [CAR]: { soc: 41, lat: 38.1, marker: "MARCA" } } },
  [ZE]: { password: "pass.ze", cars: { [CAR2]: { soc: 70, lat: 39.1, marker: "MARCA-ZE" } } },
};
let dir, byd, app, ana;
/** Requests that contact the car, for one person. */
const car = (email) => byd.log.requests.filter((r) => r.email === email && /RealTime|Gps|smartCharge/.test(r.endpoint)).length;
const set = (v, cookie = ana) => app.request("/api/settings", { method: "PUT", cookie, body: { changes: { BYD_TRAVEL_MODE: v } } });
const report = async () => (await app.request(`/api/history/${CAR}`, { cookie: ana })).json;
const quiet = async (email) => { for (let n = -1; n !== car(email); ) { n = car(email); await sleep(2500); } };

before(async () => {
  dir = workspace();
  byd = await fakeByd(accounts, dir);
  // The variable is ignored: each person turns it on for their own car.
  app = await startApp(dir, byd, { BYD_USERNAME: ANA, BYD_TRAVEL_MODE: "1" });
  ana = (await app.login(ANA, "pass.ana")).cookie;
  await until(async () => (await report()).collector.lastPoll, "primeira leitura");
  await quiet(ANA);
});
after(async () => {
  await app?.stop();
  byd?.close();
});

test("nothing but Atualizar contacts the car, while charging or not", async () => {
  accounts[ANA].cars[CAR].realtime = { chargingState: 1 };
  accounts[ANA].cars[CAR].charging = { chargingState: 1 };
  assert.equal((await set("1")).status, 200);
  const n = car(ANA);
  assert.equal((await app.request("/api/vehicles", { cookie: ana })).json.travelMode, true);
  for (const q of ["", "?refresh=1", "?peek=1"]) assert.equal((await app.request(`/api/vehicles/${CAR}${q}`, { cookie: ana })).status, 200, q);
  await app.request(`/api/vehicles/${CAR}/realtime`, { method: "POST", cookie: ana });
  await app.request("/api/settings", { method: "POST", cookie: ana, body: { action: "restart-collector" } });
  assert.ok((await app.login(ANA, "pass.ana")).cookie);
  await sleep(8000); // the background reading would start after 5 s
  assert.equal(car(ANA), n);
  accounts[ANA].cars[CAR].soc = 44;
  const r = await app.request(`/api/vehicles/${CAR}?refresh=1&manual=1`, { cookie: ana });
  assert.equal(r.json.realtime.elecPercent, 44);
  assert.ok(car(ANA) > n);
  const after = car(ANA);
  await sleep(6000);
  assert.equal(car(ANA), after, "one Atualizar does not start the automatic ones");
});

test("Agora and Administração say it is on, not that something failed", async () => {
  assert.deepEqual((await report()).collector.next, { state: "travel", at: null });
  const me = (await app.request("/api/people", { cookie: ana })).json.people.find((p) => p.me);
  assert.equal(me.status, "travel");
  assert.equal(me.failing, false);
});

test("somebody else's car goes on being read", async () => {
  await app.request("/api/people", { method: "POST", cookie: ana, body: { action: "allow", email: ZE } });
  const ze = (await app.login(ZE, "pass.ze")).cookie;
  await until(() => car(ZE) > 0, "leitura do carro do Zé");
  assert.equal((await app.request("/api/vehicles", { cookie: ze })).json.travelMode, false);
});

test("it stays on after a restart, and with nothing saved it asks for Atualizar", async () => {
  await app.stop();
  const n = car(ANA);
  app = await startApp(dir, byd, { BYD_USERNAME: ANA });
  await sleep(8000);
  assert.equal(car(ANA), n);
  await app.stop();
  const id = users(dir).users.find((u) => u.email === ANA).id;
  const history = path.join("data/users", id, "history", `${CAR}.jsonl`);
  const saved = readFileSync(path.join(dir, history), "utf8");
  write(dir, history, "");
  app = await startApp(dir, byd, { BYD_USERNAME: ANA });
  const r = await app.request(`/api/vehicles/${CAR}?refresh=1`, { cookie: ana });
  assert.equal(r.status, 409);
  assert.match(r.json.error, /Atualizar/);
  assert.equal(car(ANA), n);
  await app.stop();
  write(dir, history, saved);
  app = await startApp(dir, byd, { BYD_USERNAME: ANA });
});

test("turned off, the readings start again by themselves and the days in between make no trip", async () => {
  const id = users(dir).users.find((u) => u.email === ANA).id;
  const file = path.join(dir, "data/users", id, "travel.json");
  // As if it had been on for two days, since a reading at 1000 km.
  const back = Date.now() - 48 * HOUR;
  const list = JSON.parse(readFileSync(file, "utf8"));
  assert.equal(list.length, 1);
  assert.equal(list[0].to, null);
  write(dir, path.join("data/users", id, "travel.json"), [{ from: back, to: null }]);
  await app.stop();
  write(dir, path.join("data/users", id, "history", `${CAR}.jsonl`), JSON.stringify({ t: back - MIN, src: "poll", soc: 90, rangeKm: 360, odoKm: 1000, speed: 0, charging: false, chargePowerKw: null }) + "\n");
  app = await startApp(dir, byd, { BYD_USERNAME: ANA });
  const n = car(ANA);
  assert.equal((await set("0")).status, 200);
  await until(() => car(ANA) > n, "leitura automática", 15_000);
  await until(async () => (await report()).snapshots === 2, "leitura gravada");
  const r = await report();
  assert.equal(r.collector.next.state, "on");
  assert.deepEqual([r.trips, r.charges], [[], []]);
  assert.equal(r.totals.km, 0);
  const [i] = JSON.parse(readFileSync(file, "utf8"));
  assert.ok(i.to > i.from);
  assert.equal(i.seen[CAR].soc, 44);
});
