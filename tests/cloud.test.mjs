/**
 * Cloud mode: two dashboards that share nothing but the database, like two
 * servers of Vercel. Needs a PostgREST in front of a PostgreSQL with
 * supabase/esquema.sql applied, the same pieces Supabase is made of:
 *   PULSE_TEST_POSTGREST=http://127.0.0.1:3999 PULSE_TEST_JWT=<service_role> npm test
 * The database must be empty. Without those variables this file is skipped.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { after, before, test } from "node:test";
import { fakeByd } from "./fake-byd.mjs";
import { ROOT, sleep, startApp, tree, until, users, workspace } from "./helpers.mjs";

const REST = process.env.PULSE_TEST_POSTGREST;
const JWT = process.env.PULSE_TEST_JWT;
const skip = !REST;
const ANA = "ana@exemplo.pt", ZE = "ze@exemplo.pt", BIA = "bia@exemplo.pt", CAR = "LGXAAAAAAAAAAAAA1";
const accounts = {
  [ANA]: { password: "pass.ana", cars: { [CAR]: { soc: 41, lat: 38.11111, marker: "MARCA-ANA", gpsByPush: true } } },
  [ZE]: { password: "pass.ze", cars: { LGXZZZZZZZZZZZZZ9: { soc: 9, lat: 1, marker: "MARCA-ZE" } } },
  [BIA]: { password: "pass.bia", cars: { LGXCCCCCCCCCCCCC3: { soc: 9, lat: 1, marker: "MARCA-BIA" } } },
};
const car = accounts[ANA].cars[CAR];
let mac, byd, gate, env, a, b, ana, sent = "", down = false;

const script = (args = [], input = "") =>
  new Promise((done) => {
    const child = spawn(process.execPath, [path.join(ROOT, "scripts/nuvem.mjs"), ...args], { cwd: mac, env: { ...process.env, BYD_KEY_FILE: path.join(mac, "outside/secret.key"), BYD_SKIP_PORT_CHECK: "1" } });
    const r = { stdout: "", stderr: "" };
    for (const k of ["stdout", "stderr"]) child[k].on("data", (d) => (r[k] += d));
    child.on("close", (status) => done({ ...r, status }));
    child.stdin.end(input);
  });
const cron = (app, secret = env.CRON_SECRET) => app.request("/api/cron", { headers: { authorization: `Bearer ${secret}` } });
const rows = async (q) => (await fetch(`${REST}/${q}`, { headers: { authorization: `Bearer ${JWT}` } })).json();
const lineCount = async (kind) => (await rows(`pulse_lines?select=id&kind=eq.${kind}`)).length;
const post = (app, route, cookie, body) => app.request(route, { method: "POST", cookie, body });
const start = async (dir) => startApp(dir, byd, { ...env, PORT: "" });

before(async () => {
  if (skip) return;
  // Supabase's address has /rest/v1 in front, and can be down.
  gate = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", async () => {
      if (down) return res.writeHead(503).end("{}");
      sent += req.url + body;
      const r = await fetch(REST + req.url.replace(/^\/rest\/v1/, ""), { method: req.method, headers: { "content-type": "application/json", authorization: req.headers.authorization ?? "" }, body: req.method === "GET" ? undefined : body });
      res.writeHead(r.status, { "content-type": "application/json" }).end(await r.text());
    });
  });
  await new Promise((r) => gate.listen(0, "127.0.0.1", r));

  mac = workspace();
  byd = await fakeByd(accounts, mac);
  byd.log.rotate = true;
  const local = await startApp(mac, byd, { BYD_USERNAME: ANA });
  const cookie = (await local.login(ANA, "pass.ana")).cookie;
  await local.request(`/api/vehicles/${CAR}?refresh=1`, { cookie });
  await until(() => byd.connected(ANA), "MQTT no Mac");
  await sleep(6000); // the first background reading
  await local.stop();
  // A charge from 30 to 35 %, earlier than the readings above.
  const history = path.join(mac, "data/users", users(mac).users[0].id, "history", `${CAR}.jsonl`);
  const r = (min, soc) => JSON.stringify({ t: Date.now() - min * 60_000, src: "poll", soc, rangeKm: soc * 3, odoKm: 1, speed: 0, charging: true, chargePowerKw: 2, lat: null, lon: null, gpsT: null });
  writeFileSync(history, `${r(50, 30)}\n${r(40, 35)}\n${readFileSync(history, "utf8")}`);
});
after(async () => {
  await Promise.all([a?.stop(), b?.stop()]);
  byd?.close();
  gate?.closeAllConnections();
  gate?.close();
});

test("the script sends the data encrypted, once, and stops the dashboard here", { skip }, async () => {
  const url = `http://127.0.0.1:${gate.address().port}`;
  writeFileSync(path.join(mac, ".env.local"), "BYD_PRICE_KWH=0.15\nBYD_PASSWORD=nao-enviar\n");
  const id = users(mac).users[0].id;
  const history = path.join(mac, "data/users", id, "history", `${CAR}.jsonl`);
  // Two readings with the same time, which can happen, and a line cut short.
  const last = readFileSync(history, "utf8").trim().split("\n").at(-1);
  writeFileSync(history, `${readFileSync(history, "utf8")}${JSON.stringify({ ...JSON.parse(last), charging: true })}\n{"t":17\n`);
  const wrong = await script([], `${url}\nsb_publishable_x\n`);
  assert.equal(wrong.status, 1);
  const r = await script([], `${url}\n${JWT}\n`);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.doesNotMatch(r.stdout + r.stderr, new RegExp(JWT));
  env = Object.fromEntries(readFileSync(path.join(mac, ".env.vercel"), "utf8").trim().split("\n").map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
  assert.equal(env.BYD_OWNER_EMAIL, ANA);
  assert.equal(env.BYD_PRICE_KWH, "0.15");
  assert.ok(!("BYD_PASSWORD" in env));
  const files = tree(path.join(mac, "data"));
  const count = (f) => Object.entries(files).find(([n]) => n.endsWith(f))[1].trim().split("\n").length;
  assert.equal(await lineCount("h"), count(`${CAR}.jsonl`) - 1);
  assert.match(r.stdout, /igual ao que está neste computador[^]*1 linhas estragadas/);
  assert.equal(await lineCount("e"), count("events.jsonl"));
  assert.equal((await script([], "")).status, 1, "a second time is refused");
  const local = await startApp(mac, byd);
  const res = await local.request("/login");
  await local.stop();
  assert.equal(res.status, 503);
  assert.match(res.text, /cloud/);
});

test("both servers have the data and the saved password, without asking BYD", { skip }, async () => {
  const logins = byd.log.logins.length;
  const requests = byd.log.requests.length;
  [a, b] = await Promise.all([start(workspace()), start(workspace())]);
  ana = (await a.login(ANA, "pass.ana")).cookie;
  assert.ok(ana);
  const peek = await b.request(`/api/vehicles/${CAR}?peek=1`, { cookie: ana });
  assert.equal(peek.status, 200, peek.text);
  assert.match(peek.text, /MARCA-ANA/);
  const history = await b.request(`/api/history/${CAR}`, { cookie: ana });
  assert.equal(history.status, 200);
  assert.ok(history.json.snapshots > 0);
  assert.equal(history.json.pricePerKwh, 0.15);
  assert.equal(byd.log.logins.length, logins);
  assert.equal(byd.log.requests.length, requests);
  for (const route of ["/login", "/home"]) assert.ok([200, 307].includes((await b.request(route, { cookie: ana })).status));
});

test("two people who join at once on different servers are both kept", { skip }, async () => {
  const [x, y] = await Promise.all([a.login(ZE, "pass.ze"), b.login(BIA, "pass.bia")]);
  assert.deepEqual([x.status, y.status], [200, 200], x.text + y.text);
  const { people } = (await b.request("/api/people", { cookie: ana })).json;
  assert.deepEqual(people.map((p) => p.email).sort(), [ANA, BIA, ZE]);
  // Removed on both servers at once, neither comes back.
  const gone = await Promise.all([ZE, BIA].map((e, i) => post(i ? a : b, "/api/people", ana, { action: "remove", id: people.find((p) => p.email === e).id })));
  assert.deepEqual(gone.map((r) => r.status), [200, 200]);
  for (const s of [a, b]) assert.deepEqual((await s.request("/api/people", { cookie: ana })).json.people.map((p) => p.email), [ANA]);
  assert.deepEqual((await b.request("/api/auth/login")).json, { open: true, max: 10, anyCountry: false });
});

test("strangers stay out: no cookie, wrong cron secret", { skip }, async () => {
  assert.equal((await a.request("/api/settings")).status, 401);
  assert.equal((await cron(a, "errado")).status, 401);
  assert.equal((await a.request("/api/cron")).status, 401);
});

test("the public page says that the published dashboard is for Portugal", { skip }, async () => {
  const { text } = await a.request("/");
  assert.match(text, /open to users in Portugal/);
  assert.doesNotMatch(text, /You choose the country/);
});

test("one cron call reads the car, with the position that only comes by MQTT", { skip }, async () => {
  car.soc = 55;
  car.lat = 38.22222;
  byd.log.mqtt.total = 0;
  const e = await lineCount("e");
  const t = Date.now();
  assert.equal((await cron(a)).status, 200);
  assert.ok(Date.now() - t < 5000, "answers before reading");
  await until(async () => (await lineCount("e")) > e && byd.log.mqtt.open === 0, "leitura do cron");
  await sleep(500);
  const h = await b.request(`/api/history/${CAR}/readings?from=${Date.now() - 60_000}&to=${Date.now() + 60_000}`, { cookie: ana });
  assert.ok(h.json.readings.some((r) => r.soc === 55 && r.lat === 38.22222), h.text.slice(0, 500));
  assert.equal(byd.log.mqtt.total, 1);
  const s = (await b.request("/api/settings", { cookie: ana })).json;
  assert.equal(s.cloud, true);
  assert.equal(s.collector.running, true);
  assert.equal(s.collector.mqtt, "connected");
  assert.equal(s.collector.lastError, null);
  // The car had moved, so the next one is 5 minutes later, at the pace of the cron calls. Agora reads it from the history report, on any server.
  const next = (await b.request(`/api/history/${CAR}`, { cookie: ana })).json.collector.next;
  assert.equal(next.state, "on");
  assert.ok(Math.abs(next.at - t - 5 * 60_000) < 10_000, `${(next.at - t) / 60_000} min`);
});

test("it is not read again before its time, nor twice at once", { skip }, async () => {
  const n = byd.log.requests.length;
  await cron(b);
  await sleep(2500);
  assert.equal(byd.log.requests.length, n);
  await post(a, "/api/settings", ana, { action: "restart-collector" });
  byd.log.mqtt.total = 0;
  byd.log.mqtt.max = 0;
  await Promise.all([cron(a), cron(b), cron(a)]);
  await until(() => byd.log.requests.length > n, "consulta pedida");
  await until(() => byd.log.mqtt.open === 0, "fim");
  await sleep(1500);
  assert.equal(byd.log.mqtt.total, 1);
  // Parked, it goes back to every 30 minutes, once the reading is saved.
  await until(async () => Math.abs((await a.request(`/api/history/${CAR}`, { cookie: ana })).json.collector.next.at - Date.now() - 30 * 60_000) < 30_000, "próxima leitura daqui a 30 min");
});

test("Atualizar during a cron reading waits for its turn, and a new BYD login reaches the other server", { skip }, async () => {
  await post(a, "/api/settings", ana, { action: "restart-collector" });
  byd.log.mqtt.max = 0;
  const logins = byd.log.logins.length;
  // BYD ends the session: whoever is first signs in again, the other one uses that session.
  accounts[ANA].tokens.encryToken = "0000000000000000";
  car.soc = 56;
  await cron(a);
  await until(() => byd.log.logins.length > logins, "novo login");
  const r = await b.request(`/api/vehicles/${CAR}?refresh=1`, { cookie: ana });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.realtime.elecPercent, 56);
  assert.equal(byd.log.mqtt.max, 1, "never two MQTT connections");
  assert.equal(byd.log.logins.length, logins + 1, "a single login for both");
  await sleep(500);
  const seen = await a.request(`/api/vehicles/${CAR}?peek=1`, { cookie: ana });
  assert.equal(seen.json.fetchedAt, r.json.fetchedAt, "the other server shows the same reading");
});

test("the change is listed once, and the live channel ends by itself", { skip }, async () => {
  const live = await b.request(`/api/live/${CAR}`, { cookie: ana });
  const hello = JSON.parse(/data: (.*)/.exec(live.text)[1]);
  assert.equal(hello.once, true);
  const soc = hello.events.flatMap((x) => x.changes).filter((c) => c.key === "elecPercent" && Number(c.to) === 56);
  assert.equal(soc.length, 1);
  assert.equal(new Set(hello.events.map((x) => x.id)).size, hello.events.length);
});

test("a price set on one server is there on the other; signing out counts on both", { skip }, async () => {
  assert.equal((await a.request("/api/settings", { method: "PUT", cookie: ana, body: { changes: { BYD_PRICE_KWH: "0.21" } } })).status, 200);
  assert.equal((await b.request(`/api/history/${CAR}`, { cookie: ana })).json.pricePerKwh, 0.21);
  const other = (await b.login(ANA, "pass.ana")).cookie;
  assert.equal((await post(b, "/api/auth/logout", other, {})).status, 200);
  assert.equal((await a.request("/api/settings", { cookie: other })).status, 401);
  assert.equal((await a.request("/api/settings", { cookie: ana })).status, 200);
});

test("only BYD_OWNER_EMAIL gets the size of the database", { skip }, async () => {
  const size = (await b.request("/api/people", { cookie: ana })).json.supabaseBytes;
  assert.ok(Number.isInteger(size) && size > 1024 * 1024, String(size));
  const ze = (await a.login(ZE, "pass.ze")).cookie;
  assert.ok(ze);
  assert.equal((await a.request("/api/people", { cookie: ze })).status, 403);
  for (const cookie of [ana, ze]) {
    const r = await a.request("/api/settings", { cookie });
    assert.equal(r.status, 200, r.text);
    assert.ok(!r.text.includes("supabaseBytes"), r.text);
  }
  const { people } = (await a.request("/api/people", { cookie: ana })).json;
  assert.equal((await post(a, "/api/people", ana, { action: "remove", id: people.find((p) => p.email === ZE).id })).status, 200);
});

test("the price of a charge set on one server is used and cleared on the other", { skip }, async () => {
  const charge = async (app) => (await app.request(`/api/history/${CAR}`, { cookie: ana })).json.charges.at(-1);
  const put = (app, price) => app.request(`/api/history/${CAR}/charge-price`, { method: "PUT", cookie: ana, body: { key, price } });
  const { key, ownPrice } = await charge(b);
  assert.equal(ownPrice, false);
  assert.equal((await put(a, "0,1")).status, 200);
  assert.equal((await charge(b)).priceKwh, 0.1);
  assert.equal((await put(b, null)).status, 200);
  assert.equal((await charge(a)).ownPrice, false);
  assert.equal((await put(a, 0.05)).status, 200);
});

test("only BYD_OWNER_EMAIL opens Administração, also on a server that has just started", { skip }, async () => {
  const c = await start(workspace());
  const page = await c.request("/admin", { cookie: ana });
  assert.equal(page.status, 200, page.text.slice(0, 300));
  const r = await c.request("/api/people", { cookie: ana });
  await c.stop();
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.scheduler.calling, true);
  assert.ok(r.json.people[0].bytes > 0 && r.json.people[0].lastPoll > 0, r.text);
  assert.doesNotMatch(r.text, /MARCA|LGX/);
  const ze = (await a.login(ZE, "pass.ze")).cookie;
  assert.ok(ze);
  assert.equal((await b.request("/admin", { cookie: ze })).status, 307);
  assert.equal((await b.request("/api/people", { cookie: ze })).status, 403);
  const { people } = (await a.request("/api/people", { cookie: ana })).json;
  assert.equal((await post(a, "/api/people", ana, { action: "remove", id: people.find((p) => p.email === ZE).id })).status, 200);
});

test("Modo Viagem: the cron job leaves the car alone, on every server, until it is turned off", { skip }, async () => {
  const contacts = () => byd.log.requests.filter((r) => /RealTime|Gps|smartCharge/.test(r.endpoint)).length;
  const set = (app, v) => app.request("/api/settings", { method: "PUT", cookie: ana, body: { changes: { BYD_TRAVEL_MODE: v } } });
  assert.equal((await set(a, "1")).status, 200);
  const n = contacts();
  await Promise.all([cron(a), cron(b)]);
  assert.equal((await b.request(`/api/vehicles/${CAR}?refresh=1`, { cookie: ana })).status, 200);
  await sleep(5000);
  assert.equal(contacts(), n);
  assert.deepEqual((await b.request(`/api/history/${CAR}`, { cookie: ana })).json.collector.next, { state: "travel", at: null });
  const me = (await b.request("/api/people", { cookie: ana })).json.people.find((p) => p.me);
  assert.deepEqual([me.status, me.failing, me.lastError], ["travel", false, null]);
  car.soc = 57;
  assert.equal((await b.request(`/api/vehicles/${CAR}?refresh=1&manual=1`, { cookie: ana })).json.realtime.elecPercent, 57);
  const after = contacts();
  await cron(a);
  await sleep(4000);
  assert.equal(contacts(), after);
  assert.equal((await set(b, "0")).status, 200);
  const off = Date.now();
  await cron(a);
  await until(async () => (await b.request(`/api/history/${CAR}`, { cookie: ana })).json.collector.lastPoll > off, "leitura do cron depois de desligar");
  assert.ok(contacts() > after);
});

test("after a 1033 the cron job stops signing in", { skip }, async () => {
  byd.log.refuse = () => true;
  accounts[ANA].tokens.encryToken = "1111111111111111";
  await post(a, "/api/settings", ana, { action: "restart-collector" });
  const n = byd.log.logins.length;
  await cron(a);
  await until(() => byd.log.logins.length > n, "login recusado");
  await sleep(4000);
  await post(b, "/api/settings", ana, { action: "restart-collector" });
  await cron(b);
  await sleep(4000);
  assert.equal(byd.log.logins.length, n + 1);
  const me = (await a.request("/api/people", { cookie: ana })).json.people.find((p) => p.me);
  assert.equal(me.status, "paused");
  assert.match(me.lastError.pt, /pausa/, "Administração says why");
  assert.deepEqual((await a.request(`/api/history/${CAR}`, { cookie: ana })).json.collector.next, { state: "paused", at: null });
  byd.log.refuse = null;
});

test("password guessing is limited across servers", { skip }, async () => {
  const codes = [];
  for (let i = 0; i < 10; i++) codes.push((await (i % 2 ? a : b).login(ZE, "x")).status);
  assert.equal(codes.filter((c) => c === 429).length >= 2, true, codes.join());
});

test("without Supabase nothing is answered as if it was saved", { skip }, async () => {
  down = true;
  assert.equal((await a.request("/api/settings", { cookie: ana })).status, 503);
  assert.equal((await a.request("/home", { cookie: ana })).status, 503);
  assert.equal((await a.request("/")).status, 200, "the public page doesn't need the database");
  down = false;
  assert.equal((await a.request("/api/settings", { cookie: ana })).status, 200);
});

test("Supabase never sees who, where or which car", { skip }, () => {
  assert.ok(sent.length > 1000);
  for (const secret of [ANA, "pass.ana", CAR, "38.11", "38.22", "MARCA", "elecPercent", "settings.json", env.BYD_SECRET_KEY, env.CRON_SECRET]) assert.ok(!sent.includes(secret), secret);
});

test("the public key reads and writes nothing", { skip }, async () => {
  for (const q of ["pulse_docs", "pulse_lines", "pulse_locks", "pulse_attempts"]) assert.ok([401, 403].includes((await fetch(`${REST}/${q}`)).status), q);
  const rpc = await fetch(`${REST}/rpc/pulse_save`, { method: "POST", headers: { "content-type": "application/json" }, body: '{"p_docs":[],"p_lines":[]}' });
  assert.ok([401, 403].includes(rpc.status));
});

test("going back to the computer brings what the cloud recorded", { skip }, async () => {
  await Promise.all([a.stop(), b.stop()]);
  a = b = undefined;
  const h = await lineCount("h");
  const saved = await script(["copia"]);
  assert.equal(saved.status, 0, saved.stderr);
  assert.equal((await script(["voltar"], "n\n")).status, 1);
  const r = await script(["voltar"], "s\n");
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!existsSync(path.join(mac, "data/moved-to-cloud.json")));
  const id = users(mac).users[0].id;
  assert.equal(readFileSync(path.join(mac, "data/users", id, "history", `${CAR}.jsonl`), "utf8").trim().split("\n").length, h);
  const local = await startApp(mac, byd, { BYD_COLLECTOR: "0", BYD_MQTT: "0" });
  const c = await local.login(ANA, "pass.ana");
  assert.ok(c.cookie, c.text);
  const back = await local.request(`/api/history/${CAR}/readings?from=${Date.now() - 3600_000}&to=${Date.now() + 1000}`, { cookie: c.cookie });
  assert.equal(back.json.readings.length, h);
  const report = await local.request(`/api/history/${CAR}`, { cookie: c.cookie });
  assert.equal(report.json.charges.at(-1).priceKwh, 0.05, "with the prices given to charges");
  await local.stop();
});
