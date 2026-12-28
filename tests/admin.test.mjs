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
const open = (cookie, extra = "", page = "/admin") => fetch(`${app.url}${page}`, { redirect: "manual", headers: { cookie: `byd_session=${cookie}${extra}` } });

before(async () => {
  dir = workspace();
  byd = await fakeByd(accounts, dir);
  app = await startApp(dir, byd);
  ana = (await app.login(ANA, "pass.ana")).cookie;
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

test("the site's address explains the dashboard to visitors and to who is signed in", async () => {
  const at = (cookie) => fetch(`${app.url}/`, { redirect: "manual", headers: cookie ? { cookie: `byd_session=${cookie}` } : {} });
  // An old or made-up session is a visitor too.
  for (const cookie of [null, "made-up"]) {
    const r = await at(cookie);
    assert.equal(r.status, 200);
    assert.match(await r.text(), /BYD Pulse/);
  }
  const r = await at(rui);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /Open the dashboard/);
  const home = await fetch(`${app.url}/home`, { redirect: "manual" });
  assert.equal(new URL(home.headers.get("location"), app.url).pathname, "/login");
});

test("only the administrator opens Events and gets the stored events", async () => {
  const page = await open(ana, "", "/events");
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<title>Events/);
  assert.equal((await app.request(`/api/events/${CAR_A}`, { cookie: ana })).status, 200);
  // Neither with the cookie that shows the icons, nor the administrator while seeing the dashboard as anybody else.
  for (const [cookie, car, extra] of [[rui, CAR_B, ""], [rui, CAR_B, "; byd_admin=1"], [ana, CAR_A, "; byd_admin=1; byd_view=1"]]) {
    const r = await open(cookie, extra, "/events");
    assert.equal(r.status, 307);
    assert.equal(new URL(r.headers.get("location"), app.url).pathname, "/home");
    const log = await app.request(`/api/events/${car}`, { cookie, headers: { cookie: `byd_session=${cookie}${extra}` } });
    assert.equal(log.status, 403);
    assert.equal(log.json.events, undefined);
  }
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
  for (const [cookie, car, soc] of [[ana, CAR_A, 40], [rui, CAR_B, 61]]) await until(async () => {
    const live = await app.listen(car, cookie);
    await until(() => live.text.includes("\n\n"), "registo em direto");
    live.stop();
    return live.text.includes(`"to":${soc}`);
  }, "aviso guardado");
  const range = `from=${Date.now() - 3600_000}&to=${Date.now() + 60_000}`;
  for (const [cookie, car, admin] of [[ana, CAR_A, true], [rui, CAR_B, false]]) {
    const headers = { cookie: `byd_session=${cookie}; byd_admin=1` };
    const events = await app.request(`/api/events/${car}`, { cookie, headers });
    const readings = await app.request(`/api/history/${car}/readings?${range}`, { cookie, headers });
    const live = await app.listen(car, cookie);
    await until(() => live.text.includes("\n\n"), "registo em direto");
    live.stop();
    const { events: log } = JSON.parse(/data: (.*)/.exec(live.text)[1]);
    assert.ok(log.length > 0, "Home of everybody is told of new readings");
    assert.equal(log.some((e) => e.raw !== undefined), admin);
    assert.equal(log.some((e) => e.event === "mqtt-connected"), admin);
    assert.equal(events.status, admin ? 200 : 403);
    if (admin) assert.ok(events.json.events.some((e) => e.raw !== undefined) && events.json.events.some((e) => e.event === "mqtt-connected"));
    assert.equal(readings.status, admin ? 200 : 403);
    if (admin) assert.ok(readings.json.readings.length > 0 && readings.json.readings.every((s) => s.soc > 0) && readings.json.readings.some((s) => s.raw !== undefined));
    else assert.equal(readings.json.readings, undefined);
    if (!admin) for (const r of [events, readings, live]) assert.doesNotMatch(r.text, /MARCA|"raw":\{/);
    else for (const r of [events, readings, live]) assert.match(r.text, /MARCA-ANA/);
  }
});

test("only the administrator gets the diagnostics and the technical settings", async () => {
  for (const [cookie, car, admin] of [[ana, CAR_A, true], [rui, CAR_B, false]]) {
    const extra = { cookie, headers: { cookie: `byd_session=${cookie}; byd_admin=1` } };
    const [history, settings, overview] = [await app.request(`/api/history/${car}`, extra), await app.request("/api/settings", extra), await app.request(`/api/vehicles/${car}?peek=1`, extra)];
    assert.equal(history.json.admin, admin || undefined);
    for (const c of [history.json.collector, settings.json.collector]) {
      assert.equal("mqtt" in c || "lastError" in c, admin);
      assert.ok(c.next.state && c.pollMinutes > 0);
    }
    const keys = settings.json.settings.map((s) => s.key);
    for (const k of ["BYD_MQTT", "BYD_CACHE_SECONDS"]) assert.equal(keys.includes(k), admin, k);
    assert.ok(keys.includes("BYD_POLL_MINUTES") && keys.includes("BYD_TRAVEL_MODE"));
    if (!admin) assert.equal(overview.json.vehicle.tboxVersion, undefined);
    assert.equal((await app.request("/api/settings", { method: "PUT", ...extra, body: { changes: { BYD_CACHE_SECONDS: "200", BYD_PRICE_KWH: "0.3" } } })).status, admin ? 200 : 403);
    for (const action of ["clear-cache", "restart-collector", "test-login"]) assert.equal((await app.request("/api/settings", { method: "POST", ...extra, body: { action } })).status, admin ? 200 : 403, action);
  }
  assert.equal((await app.request("/api/settings", { cookie: rui })).json.settings.find((s) => s.key === "BYD_PRICE_KWH").value, "", "a refused change saves nothing");
});

test("the administrator can be answered as anybody else, and nobody gets more with that cookie", async () => {
  const as = (cookie, view) => ({ cookie, headers: { cookie: `byd_session=${cookie}; byd_admin=1; byd_view=${view}` } });
  const v = as(ana, "1");
  const [car, history, settings] = [await app.request(`/api/vehicles/${CAR_A}?peek=1`, v), await app.request(`/api/history/${CAR_A}`, v), await app.request("/api/settings", v)];
  assert.equal(car.json.realtime.elecPercent, 40);
  assert.equal(car.json.allData, undefined);
  assert.equal(history.json.admin, undefined);
  assert.equal(settings.json.role, "member");
  assert.ok(!settings.json.settings.some((s) => s.key === "BYD_MQTT"));
  assert.equal((await app.request(`/api/events/${CAR_A}`, v)).status, 403);
  for (const r of [car, history, settings]) assert.doesNotMatch(r.text, /MARCA|"raw":\{/);
  assert.equal((await app.request(`/api/history/${CAR_A}/readings?from=1&to=2`, v)).status, 403);
  assert.equal((await app.request("/api/people", v)).status, 403);
  assert.equal((await app.request("/api/integrations", v)).status, 403);
  const page = await open(ana, "; byd_view=1");
  assert.equal(page.status, 307);
  assert.match(page.headers.get("set-cookie") ?? "", /byd_admin=view/);
  assert.equal(users(dir).users.find((u) => u.email === ANA).role, "owner", "nothing is stored");
  // Turned off, everything is back. For a guest the cookie changes nothing, whatever it says.
  assert.equal((await app.request(`/api/vehicles/${CAR_A}?peek=1`, as(ana, "0"))).json.allData, true);
  assert.equal((await open(ana)).status, 200);
  for (const view of ["0", "1", "admin"]) {
    assert.equal((await app.request("/api/people", as(rui, view))).status, 403);
    assert.match((await open(rui, `; byd_view=${view}`)).headers.get("set-cookie") ?? "", /byd_admin=0/);
  }
  const other = (await app.login(ANA, "pass.ana")).cookie;
  const out = await fetch(`${app.url}/api/auth/logout`, { method: "POST", headers: { "Content-Type": "application/json", origin: app.url, cookie: `byd_session=${other}; byd_view=1` }, body: "{}" });
  assert.match(out.headers.get("set-cookie") ?? "", /byd_view=;/, "signing out turns it off");
});

test("with BYD_OWNER_EMAIL, only that account, whoever the owner is", async () => {
  await app.stop();
  app = await startApp(dir, byd, { BYD_OWNER_EMAIL: " Rui@exemplo.pt " });
  assert.equal(users(dir).users.find((u) => u.email === ANA).role, "owner");
  assert.equal((await open(ana)).status, 307);
  assert.equal((await app.request("/api/people", { cookie: ana })).status, 403);
  assert.equal((await post("/api/people", ana, { action: "remove", id: users(dir).users[1].id })).status, 403);
  assert.equal((await open(rui)).status, 200);
  assert.equal((await app.request(`/api/vehicles/${CAR_A}?peek=1`, { cookie: ana })).json.allData, undefined);
  assert.equal((await app.request(`/api/vehicles/${CAR_B}?peek=1`, { cookie: rui })).json.allData, true);
  assert.equal((await app.request(`/api/events/${CAR_A}`, { cookie: ana })).status, 403);
  assert.equal((await app.request(`/api/events/${CAR_B}`, { cookie: rui })).status, 200);
  const r = await app.request("/api/people", { cookie: rui });
  assert.equal(r.json.canTransfer, false);
  const id = (email) => users(dir).users.find((u) => u.email === email).id;
  assert.equal((await post("/api/people", rui, { action: "transfer", id: id(ANA) })).status, 400);
  assert.equal((await post("/api/people", rui, { action: "remove", id: id(RUI) })).status, 400);
  assert.equal(users(dir).users.length, 2);
});
