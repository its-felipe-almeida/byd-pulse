import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fakeByd } from "./fake-byd.mjs";
import { startApp, until, users, workspace } from "./helpers.mjs";

// Ana owns the dashboard; Rui is a guest with another car.
const ANA = "ana@exemplo.pt", RUI = "rui@exemplo.pt";
const CAR_A = "LGXAAAAAAAAAAAAA1", CAR_B = "LGXBBBBBBBBBBBBB2";
const accounts = {
  [ANA]: { password: "pass.ana", cars: { [CAR_A]: { soc: 41, lat: 38.11111, marker: "MARCA-ANA" } } },
  [RUI]: { password: "pass.rui", cars: { [CAR_B]: { soc: 62, lat: 41.22222, marker: "MARCA-RUI" } } },
};
let dir, byd, app, ana, rui;
const post = (route, cookie, body) => app.request(route, { method: "POST", cookie, body });
const open = (cookie, extra = "") => fetch(`${app.url}/admin`, { redirect: "manual", headers: { cookie: `byd_session=${cookie}${extra}` } });

before(async () => {
  dir = workspace();
  byd = await fakeByd(accounts, dir);
  app = await startApp(dir, byd);
  ana = (await app.login(ANA, "pass.ana")).cookie;
  assert.equal((await post("/api/people", ana, { action: "allow", email: RUI })).status, 200);
  rui = (await app.login(RUI, "pass.rui")).cookie;
  assert.ok(ana && rui);
});
after(async () => {
  await app?.stop();
  byd?.close();
});

test("without BYD_OWNER_EMAIL, the owner opens Administração and nobody else does", async () => {
  const page = await open(ana);
  assert.equal(page.status, 200);
  assert.match(page.headers.get("set-cookie") ?? "", /byd_admin=1/);
  assert.match(await page.text(), /Administration/);
  // Changing the cookie that shows the icon opens nothing.
  for (const extra of ["", "; byd_admin=1"]) {
    const r = await open(rui, extra);
    assert.equal(r.status, 307);
    assert.equal(new URL(r.headers.get("location"), app.url).pathname, "/home");
    assert.match(r.headers.get("set-cookie") ?? "", /byd_admin=0/);
  }
  assert.equal(new URL((await fetch(`${app.url}/admin`, { redirect: "manual" })).headers.get("location"), app.url).pathname, "/login");
  assert.equal((await app.request("/api/people", { cookie: rui, headers: { cookie: `byd_session=${rui}; byd_admin=1` } })).status, 403);
});

test("the statistics count people and say nothing about their cars", async () => {
  assert.equal((await app.request(`/api/vehicles/${CAR_B}?refresh=1`, { cookie: rui })).status, 200);
  await until(async () => (await app.request("/api/people", { cookie: ana })).json.people.every((p) => p.lastPoll), "consulta de todos", 60_000);
  const r = await app.request("/api/people", { cookie: ana });
  assert.equal(r.json.people.length, 2);
  assert.equal(r.json.scheduler, null);
  assert.equal(r.json.canTransfer, true);
  const p = r.json.people.find((x) => x.email === RUI);
  assert.deepEqual(Object.keys(p).sort(), ["bytes", "cars", "createdAt", "email", "failing", "id", "lastPoll", "me", "pollMinutes", "role", "status"]);
  assert.equal(p.cars, 1);
  assert.equal(p.status, "recording");
  assert.ok(p.bytes > 0);
  assert.doesNotMatch(r.text, /MARCA|LGX|41\.22|38\.11|"soc"|salt/);
});

test("only the administrator receives every BYD field of their car", async () => {
  const [a, r] = [await app.request(`/api/vehicles/${CAR_A}?refresh=1`, { cookie: ana }), await app.request(`/api/vehicles/${CAR_B}?refresh=1`, { cookie: rui })];
  assert.equal(a.json.allData, true);
  assert.equal(a.json.realtime.marker, "MARCA-ANA");
  for (const q of ["", "?peek=1", "?refresh=1"]) {
    const x = await app.request(`/api/vehicles/${CAR_B}${q}`, { cookie: rui, headers: { cookie: `byd_session=${rui}; byd_admin=1` } });
    assert.equal(x.json.allData, undefined);
    assert.doesNotMatch(x.text, /MARCA/);
  }
  assert.equal(r.json.realtime.elecPercent, 62);
  assert.equal(r.json.gps.latitude, 41.22222);
});

test("only the administrator receives BYD's payloads in events and trip readings", async () => {
  await until(() => byd.connected(ANA) && byd.connected(RUI), "MQTT de todos");
  byd.push(ANA, CAR_A, { elecPercent: 40, note: "MARCA-ANA" });
  byd.push(RUI, CAR_B, { elecPercent: 61, note: "MARCA-RUI" });
  for (const [cookie, car, soc] of [[ana, CAR_A, 40], [rui, CAR_B, 61]]) await until(async () => (await app.request(`/api/events/${car}`, { cookie })).json.events.some((e) => e.changes.some((c) => c.to === soc)), "aviso guardado");
  const range = `from=${Date.now() - 3600_000}&to=${Date.now() + 60_000}`;
  for (const [cookie, car, admin] of [[ana, CAR_A, true], [rui, CAR_B, false]]) {
    const headers = { cookie: `byd_session=${cookie}; byd_admin=1` };
    const events = await app.request(`/api/events/${car}`, { cookie, headers });
    const readings = await app.request(`/api/history/${car}/readings?${range}`, { cookie, headers });
    const live = await app.listen(car, cookie);
    await until(() => live.text.includes("\n\n"), "registo em direto");
    live.stop();
    assert.ok(events.json.events.length > 0 && readings.json.readings.length > 0);
    assert.ok(readings.json.readings.every((s) => s.soc > 0));
    for (const r of [events, readings]) assert.equal(r.json.raw, admin);
    assert.equal(events.json.events.some((e) => e.raw !== undefined), admin);
    assert.equal(readings.json.readings.some((s) => s.raw !== undefined), admin);
    if (!admin) for (const r of [events, readings, live]) assert.doesNotMatch(r.text, /MARCA|"raw":\{/);
    else for (const r of [events, readings, live]) assert.match(r.text, /MARCA-ANA/);
  }
});

test("with BYD_OWNER_EMAIL, only that account, whoever the owner is", async () => {
  await app.stop();
  app = await startApp(dir, byd, { BYD_OWNER_EMAIL: " Rui@exemplo.pt " });
  assert.equal(users(dir).users.find((u) => u.email === ANA).role, "owner");
  assert.equal((await open(ana)).status, 307);
  assert.equal((await app.request("/api/people", { cookie: ana })).status, 403);
  assert.equal((await post("/api/people", ana, { action: "allow", email: "x@exemplo.pt" })).status, 403);
  assert.equal((await open(rui)).status, 200);
  assert.equal((await app.request(`/api/vehicles/${CAR_A}?peek=1`, { cookie: ana })).json.allData, undefined);
  assert.equal((await app.request(`/api/vehicles/${CAR_B}?peek=1`, { cookie: rui })).json.allData, true);
  assert.equal((await app.request(`/api/events/${CAR_A}`, { cookie: ana })).json.raw, false);
  assert.equal((await app.request(`/api/events/${CAR_B}`, { cookie: rui })).json.raw, true);
  const r = await app.request("/api/people", { cookie: rui });
  assert.equal(r.json.canTransfer, false);
  const id = (email) => users(dir).users.find((u) => u.email === email).id;
  assert.equal((await post("/api/people", rui, { action: "transfer", id: id(ANA) })).status, 400);
  assert.equal((await post("/api/people", rui, { action: "remove", id: id(RUI) })).status, 400);
  assert.equal(users(dir).users.length, 2);
});
