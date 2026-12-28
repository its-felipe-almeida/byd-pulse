import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { fakeByd } from "./fake-byd.mjs";
import { startApp, tree, until, users, workspace } from "./helpers.mjs";

// Ana owns the dashboard, Rui has another car, Eva shares Ana's car through BYD, Zé, Bia and Leo arrive when almost every place is taken, and Gil has a BYD account without a car.
const ANA = "ana@exemplo.pt", RUI = "rui@exemplo.pt", EVA = "eva@exemplo.pt", ZE = "ze@exemplo.pt", BIA = "bia@exemplo.pt", LEO = "leo@exemplo.pt", GIL = "gil@exemplo.pt";
const MAX = 10;
const CAR_A = "LGXAAAAAAAAAAAAA1", CAR_B = "LGXBBBBBBBBBBBBB2";
const accounts = {
  [ANA]: { password: "pass.ana", cars: { [CAR_A]: { soc: 41, lat: 38.11111, marker: "MARCA-ANA" } } },
  [RUI]: { password: "pass.rui", cars: { [CAR_B]: { soc: 62, lat: 41.22222, marker: "MARCA-RUI" } } },
  [EVA]: { password: "pass.eva", cars: { [CAR_A]: { soc: 41, lat: 38.11111, marker: "MARCA-EVA" } } },
  [ZE]: { password: "pass.ze", cars: { LGXZZZZZZZZZZZZZ9: { soc: 9, lat: 1, marker: "MARCA-ZE" } } },
  [BIA]: { password: "pass.bia", cars: { LGXCCCCCCCCCCCCC3: { soc: 9, lat: 1, marker: "MARCA-BIA" } } },
  [LEO]: { password: "pass.leo", cars: { LGXDDDDDDDDDDDDD4: { soc: 9, lat: 1, marker: "MARCA-LEO" } } },
  [GIL]: { password: "pass.gil", cars: {} },
};
let dir, byd, app, ana, rui, eva;
const post = (route, cookie, body) => app.request(route, { method: "POST", cookie, body });
const folder = (email) => path.join(dir, "data/users", users(dir).users.find((u) => u.email === email).id);

before(async () => {
  dir = workspace();
  byd = await fakeByd(accounts, dir);
  // The price and account in .env.local are the owner's.
  app = await startApp(dir, byd, { BYD_USERNAME: ANA, BYD_PASSWORD: "", BYD_PRICE_KWH: "0.77" });
});
after(async () => {
  await app?.stop();
  byd?.close();
});

test("the first account becomes the owner", async () => {
  ana = (await app.login(ANA, "pass.ana")).cookie;
  assert.ok(ana);
  assert.equal(users(dir).users[0].role, "owner");
});

test("anybody with a BYD account and a car joins, as a guest; only the owner manages people", async () => {
  assert.deepEqual((await app.request("/api/auth/login")).json, { open: true, max: MAX, anyCountry: true });
  assert.equal((await app.login(RUI, "errada")).status, 400);
  assert.equal((await app.login(ZE, "x")).status, 400);
  const noCar = await app.login(GIL, "pass.gil");
  assert.equal(noCar.status, 400);
  assert.match(noCar.json.error.pt, /nenhum carro/);
  assert.equal(users(dir).users.length, 1, "a wrong password or an account without a car creates nobody");
  rui = (await app.login(RUI, "pass.rui")).cookie;
  eva = (await app.login(EVA, "pass.eva")).cookie;
  assert.ok(rui && eva);
  assert.deepEqual(users(dir).users.map((u) => u.role), ["owner", "member", "member"]);
  assert.equal((await app.request("/api/people", { cookie: rui })).status, 403);
  for (const body of [{ action: "remove", id: users(dir).users[0].id }, { action: "transfer", id: users(dir).users[1].id }, { action: "remove-legacy" }]) {
    assert.equal((await post("/api/people", rui, body)).status, 403);
  }
});

test("nobody reaches another person's car, whatever they change in the request", async () => {
  for (const [cookie, vin] of [[ana, CAR_A], [rui, CAR_B], [eva, CAR_A]]) {
    const r = await app.request(`/api/vehicles/${vin}?refresh=1`, { cookie });
    assert.equal(r.status, 200);
  }
  const id = users(dir).users[0].id;
  const vins = [CAR_A, CAR_A.toLowerCase(), encodeURIComponent(`../../${id}/history/${CAR_A}`), `${CAR_B}%2F..%2F${CAR_A}`, "events", "%E0%A4%A"];
  const routes = (v) => [
    ["GET", `/api/vehicles/${v}`], ["GET", `/api/vehicles/${v}?refresh=1`], ["GET", `/api/vehicles/${v}?peek=1`], ["POST", `/api/vehicles/${v}/realtime`],
    ["GET", `/api/history/${v}`], ["GET", `/api/history/${v}/readings?from=1&to=2`], ["GET", `/api/events/${v}`], ["GET", `/api/live/${v}`],
  ];
  for (const v of vins) for (const [method, route] of routes(v)) {
    const r = await app.request(route, { method, cookie: rui, body: method === "POST" ? {} : undefined });
    // Next.js itself answers 500 to a badly encoded address, before any of this code.
    assert.ok([400, 404, ...(v === "%E0%A4%A" ? [500] : [])].includes(r.status), `${method} ${route} -> ${r.status}`);
    assert.doesNotMatch(r.text, /MARCA-(ANA|EVA)|38\.11111/);
  }
  // Naming somebody else in the query, headers or body changes nothing.
  for (const extra of [`?uid=${id}`, `?user=${id}`, `?email=${ANA}`]) {
    const r = await app.request(`/api/vehicles${extra}`, { cookie: rui, headers: { "x-user-id": id } });
    assert.deepEqual(r.json.vehicles.map((x) => x.vin), [CAR_B]);
    assert.equal((await app.request(`/api/settings${extra}`, { cookie: rui })).json.settings.find((s) => s.key === "BYD_USERNAME").value, RUI);
  }
  assert.deepEqual(byd.log.foreign, [], "BYD was never asked for a car of somebody else");
});

test("a session cookie cannot be turned into somebody else's", async () => {
  const [exp, , sig] = rui.split(".");
  const id = users(dir).users[0].id;
  for (const c of [`${exp}.${id}.${sig}`, `${exp}.${sig}`, `${exp}.${id}.`, `${Number(exp) + 1}.${rui.split(".")[1]}.${sig}`, `${rui}.x`]) {
    assert.equal((await app.request("/api/settings", { cookie: c })).status, 401);
  }
});

test("two people with the same car keep separate readings, history and events", async () => {
  const a = await app.request(`/api/vehicles/${CAR_A}?peek=1`, { cookie: ana });
  const e = await app.request(`/api/vehicles/${CAR_A}?peek=1`, { cookie: eva });
  assert.match(a.text, /MARCA-ANA/);
  assert.doesNotMatch(a.text, /MARCA-EVA/);
  assert.doesNotMatch(e.text, /MARCA/, "raw fields are only for the administrator");
  assert.equal(e.json.vehicle.autoAlias, `carro de ${EVA}`);
  assert.equal(e.json.realtime.elecPercent, 41);
  const log = await app.listen(CAR_A, eva);
  await until(() => log.text.includes("\n\n"), "registo em direto");
  log.stop();
  assert.match(log.text, /"event":"refresh"/);
  assert.doesNotMatch(log.text, /MARCA/);
});

test("settings are personal, and the owner's .env.local values stay with the owner", async () => {
  const price = async (cookie) => (await app.request("/api/settings", { cookie })).json.settings.find((s) => s.key === "BYD_PRICE_KWH").value;
  assert.equal(await price(ana), "0.77");
  assert.equal(await price(rui), "");
  const put = (cookie, changes) => app.request("/api/settings", { method: "PUT", cookie, body: { changes } });
  assert.equal((await put(rui, { BYD_PRICE_KWH: "0.11" })).status, 200);
  assert.equal(await price(ana), "0.77");
  assert.equal((await put(rui, { BYD_POLL_MINUTES: "1" })).status, 400);
  assert.equal((await put(rui, { BYD_USERNAME: ANA })).status, 400);
  assert.equal((await put(ana, { BYD_POLL_MINUTES: "5" })).status, 200);
});

test("live events reach only the person BYD sent them to", async () => {
  await until(() => [ANA, RUI, EVA].every((e) => byd.connected(e)), "MQTT de todos");
  const [a, r, e] = await Promise.all([app.listen(CAR_A, ana), app.listen(CAR_B, rui), app.listen(CAR_A, eva)]);
  byd.push(ANA, CAR_A, { elecPercent: 40, note: "AVISO-ANA" });
  byd.push(RUI, CAR_B, { elecPercent: 61, note: "AVISO-RUI" });
  await until(() => a.text.includes("AVISO-ANA") && r.text.includes('"to":61'), "avisos em direto");
  assert.doesNotMatch(a.text, /AVISO-RUI|MARCA-RUI|MARCA-EVA/);
  assert.doesNotMatch(r.text, /AVISO|MARCA|"raw"/, "a guest gets the change, not the payload");
  assert.doesNotMatch(e.text, /AVISO|MARCA-ANA/);
  for (const s of [a, r, e]) s.stop();
});

test("the background recording writes in each person's folder", async () => {
  await until(() => [ANA, RUI, EVA].every((m) => readFileSync(path.join(folder(m), "history/events.jsonl"), "utf8").includes('"source":"poll"')), "consulta de todos", 60_000);
  assert.ok(existsSync(path.join(folder(RUI), "history", `${CAR_B}.jsonl`)));
  assert.ok(!existsSync(path.join(folder(RUI), "history", `${CAR_A}.jsonl`)));
  assert.doesNotMatch(JSON.stringify(tree(folder(RUI))), /MARCA-(ANA|EVA)/);
  assert.deepEqual(byd.log.foreign, []);
});

test("passwords and BYD sessions are encrypted, with the key outside data/", () => {
  const files = tree(path.join(dir, "data"));
  for (const [name, text] of Object.entries(files)) {
    assert.doesNotMatch(text, /pass\.(ana|rui|eva)|signToken/, name);
    assert.equal(statSync(path.join(dir, "data", name)).mode & 0o777, 0o600, name);
  }
});

test("signing out everywhere, or a new password, ends only that person's sessions", async () => {
  const second = (await app.login(RUI, "pass.rui")).cookie;
  await post("/api/auth/logout", second, { everywhere: true });
  assert.equal((await app.request("/api/settings", { cookie: rui })).status, 401);
  assert.equal((await app.request("/api/settings", { cookie: ana })).status, 200);
  rui = (await app.login(RUI, "pass.rui")).cookie;
  accounts[RUI].password = "nova.rui";
  const changed = (await app.login(RUI, "nova.rui")).cookie;
  assert.ok(changed);
  // It is saved: the next login with it does not ask BYD, and the old one no longer opens anything.
  const asked = byd.log.logins.length;
  assert.ok((await app.login(RUI, "nova.rui")).cookie);
  assert.equal(byd.log.logins.length, asked);
  assert.equal((await app.login(RUI, "pass.rui")).cookie, undefined);
  assert.equal((await app.request("/api/settings", { cookie: rui })).status, 401);
  assert.equal((await app.request("/api/settings", { cookie: eva })).status, 200);
  rui = changed;
});

test("forgetting the account keeps the history and the seat", async () => {
  await post("/api/auth/logout", eva, { forget: true });
  assert.equal((await app.request("/api/settings", { cookie: eva })).status, 401);
  assert.ok(existsSync(path.join(folder(EVA), "history", `${CAR_A}.jsonl`)));
  assert.doesNotMatch(readFileSync(path.join(folder(EVA), "settings.json"), "utf8"), /SEALED/);
  eva = (await app.login(EVA, "pass.eva")).cookie;
  assert.ok(eva);
});

test("a removed person loses access at once and their data is deleted", async () => {
  const dirRui = folder(RUI);
  const id = users(dir).users.find((u) => u.email === RUI).id;
  const open = await app.listen(CAR_B, rui);
  const slow = app.request(`/api/vehicles/${CAR_B}?refresh=1`, { cookie: rui });
  assert.equal((await post("/api/people", ana, { action: "remove", id })).status, 200);
  await slow;
  assert.equal((await app.request("/api/settings", { cookie: rui })).status, 401);
  await until(() => open.closed, "fim da ligação em direto", 25_000);
  assert.ok(!existsSync(dirRui), "nothing brings the folder back");
  // Registration is open, so Rui can come back, as somebody new and without what was deleted.
  assert.ok((await app.login(RUI, "nova.rui")).cookie);
  assert.notEqual(users(dir).users.find((u) => u.email === RUI).id, id);
  assert.ok(!existsSync(dirRui));
});

test("ownership can be handed over", async () => {
  const id = users(dir).users.find((u) => u.email === EVA).id;
  assert.equal((await post("/api/people", ana, { action: "transfer", id })).status, 200);
  assert.equal((await app.request("/api/people", { cookie: ana })).status, 403);
  assert.equal((await app.request("/api/people", { cookie: eva })).status, 200);
});

test("the last place goes to one person, also when several arrive at once, and then registration is closed", async () => {
  const file = path.join(dir, "data/users.json");
  const list = users(dir);
  const free = MAX - 1 - list.users.length;
  const extra = Array.from({ length: free }, (_, i) => ({ id: `${i}`.padStart(16, "a"), email: `x${i}@exemplo.pt`, role: "member", salt: "s", createdAt: 1 }));
  writeFileSync(file, JSON.stringify({ ...list, users: [...list.users, ...extra] }));
  const r = await Promise.all([app.login(ZE, "pass.ze"), app.login(BIA, "pass.bia"), app.login(LEO, "pass.leo")]);
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 400, 400], r.map((x) => x.text).join());
  for (const x of r.filter((y) => y.status === 400)) assert.match(x.json.error.pt, /registo está fechado/);
  assert.equal(users(dir).users.length, MAX);
  assert.deepEqual((await app.request("/api/auth/login")).json, { open: false, max: MAX, anyCountry: true });
  const before = byd.log.logins.length;
  assert.equal((await app.login(GIL, "pass.gil")).status, 400);
  assert.equal(byd.log.logins.length, before, "refused without asking BYD");
  const again = await app.login(ANA, "pass.ana");
  assert.equal(again.status, 200, "who has an account still signs in");
  assert.equal((await post("/api/people", eva, { action: "remove", id: extra[0].id })).status, 200);
  assert.equal((await app.request("/api/auth/login")).json.open, true, "a place that is free again can be taken");
});
