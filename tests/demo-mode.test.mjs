/** The demonstration: a visitor walks through the dashboard with a made-up car, and never gets near anybody's data. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { DEMO_VIN, demoOverview, demoReport } from "../src/lib/demo-car.ts";
import { demoStart } from "../src/lib/demo-mode.ts";
import { fakeByd } from "./fake-byd.mjs";
import { ROOT, startApp, tree, workspace } from "./helpers.mjs";

const HOUR = 3_600_000;

test("whatever the day and the hour, the car has a history that adds up and a charge going on", () => {
  // Summer and winter time, and every day of the week.
  for (let i = 0; i < 60; i++) {
    const start = Date.parse("2026-10-20T00:10:00Z") + i * 29 * HOUR;
    const r = demoReport(start, start + 1000, null);
    const when = new Date(start).toISOString();
    assert.ok(r.trips.length > 100 && r.charges.length > 15, when);
    assert.ok(r.socSeries.every((s) => s.soc >= 15 && s.soc <= 100), when);
    assert.ok(r.trips.every((t) => t.end < start && t.km > 5 && t.path.length > 2), when);
    assert.ok(r.charges.some((c) => c.kind === "DC") && r.charges.some((c) => c.priceKwh === 0), when);
    const o = demoOverview(start, start + 1000, "en", false);
    assert.equal(o.realtime.chargingState, 1, when);
    assert.ok(o.realtime.elecPercent < 80, when);
    assert.equal(o.realtime.elecPercent, r.socSeries.at(-1).soc, when);
    assert.equal(o.realtime.totalMileage, r.trips[0].endOdoKm, when);
    assert.ok(r.collector.next.at > start + 1000, when);
  }
});

test("the charge goes on while the page is open, and ends", () => {
  const start = Date.parse("2026-12-28T16:00:00Z");
  const level = (hours) => demoOverview(start, start + hours * HOUR, "pt", true).realtime;
  assert.ok(level(1).elecPercent > level(0).elecPercent);
  assert.deepEqual([level(11).elecPercent, level(11).chargingState], [100, 0]);
  assert.equal(demoReport(start, start + HOUR, "w:2026-12-21").period.kind, "week");
});

test("only a recent start counts", () => {
  const now = Date.now();
  assert.equal(demoStart(String(now - HOUR), now), now - HOUR);
  for (const bad of [undefined, "", "1", "x", String(now + HOUR), String(now - 13 * HOUR)]) assert.equal(demoStart(bad, now), null);
});

test("the demonstration's code can't reach sessions, stored data or BYD", () => {
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const [, from] of readFileSync(file, "utf8").matchAll(/^import (?!type )[^;]*? from "([^"]+)";/gm)) {
      assert.ok(from.startsWith("."), `${path.relative(ROOT, file)} imports ${from}`);
      visit(path.join(path.dirname(file), from));
    }
  };
  visit(path.join(ROOT, "src/lib/demo-api.ts"));
  assert.ok(seen.size > 5);
  assert.doesNotMatch([...seen].join("\n"), /\/(auth|users|cloud|security)\/|store\.ts|service\.ts|client\.ts/);
});

const ANA = "ana@example.com", CAR = "LGXAAAAAAAAAAAAA1";
let dir, app, byd, ana;
before(async () => {
  dir = workspace();
  byd = await fakeByd({ [ANA]: { password: "pw-ana", cars: { [CAR]: { soc: 41, lat: 38.11111 } } } }, dir);
  app = await startApp(dir, byd, { BYD_COLLECTOR: "0" });
  ana = (await app.login(ANA, "pw-ana")).cookie;
  assert.ok(ana);
});
after(async () => {
  await app?.stop();
  byd?.close();
});
const get = (route, cookie = "") => fetch(app.url + route, { redirect: "manual", headers: { cookie } });
const to = (r) => new URL(r.headers.get("location"), app.url).pathname;
const demo = () => `byd_demo=${Date.now()}`;

test("a visitor opens it from the public page, and sees the pages of a common user", async () => {
  assert.match(await (await get("/")).text(), /href="\/demo"/);
  assert.doesNotMatch(await (await get("/", `byd_session=${ana}`)).text(), /href="\/demo"/);
  const r = await get("/demo");
  assert.deepEqual([r.status, to(r)], [307, "/home"]);
  assert.match(r.headers.get("set-cookie"), /byd_demo=\d{13}; Path=\//);
  for (const route of ["/home", "/history", "/settings"]) {
    const page = await get(route, demo());
    assert.equal(page.status, 200, route);
    assert.match(page.headers.get("set-cookie"), /byd_admin=demo/);
  }
  for (const route of ["/admin", "/events"]) assert.equal(to(await get(route, demo())), "/home", route);
  // The way to sign in stays open, and without the cookie nothing changed.
  assert.equal((await get("/login", demo())).status, 200);
  assert.equal(to(await get("/home")), "/login");
  assert.equal((await get("/api/vehicles")).status, 401);
});

test("its answers only have the made-up car, and nothing is saved or asked to BYD", async () => {
  const before = tree(path.join(dir, "data"));
  const json = async (route) => (await get(route, demo())).json();
  assert.deepEqual((await json("/api/vehicles")).vehicles.map((v) => v.vin), [DEMO_VIN]);
  const car = await json(`/api/vehicles/${DEMO_VIN}?refresh=1&manual=1`);
  assert.equal(car.vin, DEMO_VIN);
  assert.equal(car.allData, undefined);
  assert.equal((await json(`/api/history/${DEMO_VIN}?period=all`)).admin, undefined);
  assert.ok((await json("/api/settings")).settings.every((s) => !["BYD_MQTT", "BYD_CACHE_SECONDS", "BYD_PASSWORD"].includes(s.key)));
  assert.match(await (await get(`/api/live/${DEMO_VIN}`, demo())).text(), /^event: hello\n/);
  for (const route of [`/api/vehicles/${CAR}`, `/api/history/${CAR}`, `/api/live/${CAR}`, `/api/events/${CAR}`, `/api/history/${DEMO_VIN}/readings`, "/api/people", "/api/integrations"]) {
    assert.equal((await get(route, demo())).status, 404, route);
  }
  for (const [method, route] of [["PUT", "/api/settings"], ["POST", "/api/settings"], ["PUT", `/api/history/${DEMO_VIN}/trip-price`], ["POST", "/api/people"], ["POST", "/api/auth/logout"]]) {
    assert.equal((await app.request(route, { method, body: {}, headers: { cookie: demo() } })).status, 403, route);
  }
  assert.deepEqual(tree(path.join(dir, "data")), before);
});

test("a session always comes first, and signing in ends the demonstration", async () => {
  const both = `byd_session=${ana}; ${demo()}`;
  assert.deepEqual((await (await get("/api/vehicles", both)).json()).vehicles.map((v) => v.vin), [CAR]);
  const own = await get("/demo", `byd_session=${ana}`);
  assert.equal(to(own), "/home");
  assert.doesNotMatch(own.headers.get("set-cookie") ?? "", /byd_demo/);
  // An ended session asks to sign in, never shows a made-up car in its place; choosing the demonstration drops it.
  assert.equal(to(await get("/home", `byd_session=ended; ${demo()}`)), "/login");
  assert.match((await get("/demo", "byd_session=ended")).headers.get("set-cookie"), /byd_session=;/);
  const login = await fetch(`${app.url}/api/auth/login`, { method: "POST", headers: { origin: app.url, "content-type": "application/json", cookie: demo() }, body: JSON.stringify({ username: ANA, password: "pw-ana" }) });
  assert.equal(login.status, 200);
  assert.match(login.headers.get("set-cookie"), /byd_demo=;/);
});
