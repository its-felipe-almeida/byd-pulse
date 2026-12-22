import assert from "node:assert/strict";
import { appendFileSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import { md5Hex } from "../src/lib/byd/crypto.ts";
import { fakeByd } from "./fake-byd.mjs";
import { sleep, startApp, tree, until, users, workspace, write } from "./helpers.mjs";

const ANA = "Ana@exemplo.pt", RUI = "rui@exemplo.pt", VIN = "LGXAAAAAAAAAAAAA1", VIN_B = "LGXBBBBBBBBBBBBB2";
const accounts = () => ({
  "ana@exemplo.pt": { password: "pass.ana", cars: { [VIN]: { soc: 41, lat: 38.1, marker: "A" } } },
  [RUI]: { password: "pass.rui", cars: { [VIN_B]: { soc: 62, lat: 41.2, marker: "B" } } },
});
const T0 = Date.now() - 5 * 86_400_000;
const reading = (i) => JSON.stringify({ t: T0 + i * 3600_000, src: "poll", soc: 80 - i, odoKm: 1000 + i * 10, speed: 0, charging: false, raw: { realtime: { elecPercent: 80 - i } } }) + "\n";
const event = (i) => JSON.stringify({ id: i, at: T0 + i * 1000, vin: VIN, source: "poll", event: "poll", level: "info", changes: [] }) + "\n";
const lines = (fn, from, to) => Array.from({ length: to - from }, (_, i) => fn(from + i)).join("");

/** Data exactly as the single-user version writes it. No background recording, so the files only change when a test says so. */
async function legacy(extra = {}) {
  const dir = workspace();
  const byd = await fakeByd(accounts(), dir);
  const account = md5Hex(`${md5Hex(`${ANA.toLowerCase()}|${byd.url}|0`)}|${md5Hex("pass.ana")}|v2`);
  write(dir, "data/settings.json", { BYD_USERNAME: ANA, BYD_PASSWORD: "pass.ana", BYD_REGION: "eu", BYD_COUNTRY_CODE: "PT", BYD_LANGUAGE: "pt", BYD_TIME_ZONE: "Europe/Lisbon", BYD_PRICE_KWH: "0.19", BYD_COLLECTOR: "0", ...extra });
  write(dir, "data/byd-session.json", { account, session: byd.session("ana@exemplo.pt") });
  write(dir, "data/byd-login-block.json", "{}");
  write(dir, "data/vehicles.json", [{ vin: VIN, outModelType: "BYD DOLPHIN", energyType: "0" }]);
  write(dir, `data/history/${VIN}.jsonl`, lines(reading, 0, 40));
  write(dir, "data/history/events.jsonl", lines(event, 1, 30));
  write(dir, "data/session.key", "ab".repeat(32));
  return { dir, byd };
}
const mine = (dir) => path.join(dir, "data/users", users(dir).users[0].id);
const count = (dir) => readFileSync(path.join(mine(dir), "history", `${VIN}.jsonl`), "utf8").trim().split("\n").length;

describe("upgrade from the single-user version", { concurrency: true }, () => {
  test("keeps history, settings and BYD session, with a checked backup; running again changes nothing", async () => {
    const { dir, byd } = await legacy();
    const old = tree(path.join(dir, "data"));
    let app = await startApp(dir, byd);
    const now = tree(path.join(dir, "data"));
    for (const [f, text] of Object.entries(old)) assert.equal(now[f], text, `${f} untouched`);
    const [backup] = readdirSync(path.join(dir, "data/backups"));
    assert.deepEqual(tree(path.join(dir, "data/backups", backup)), old);
    assert.match(now[".gitignore"], /^\*$/m);
    assert.equal(readFileSync(path.join(mine(dir), "history", `${VIN}.jsonl`), "utf8"), old[`history/${VIN}.jsonl`]);
    assert.doesNotMatch(JSON.stringify(tree(path.join(dir, "data/users"))), /pass\.ana|signToken/);

    const { cookie } = await app.login("ana@exemplo.pt", "pass.ana");
    assert.ok(cookie);
    const settings = (await app.request("/api/settings", { cookie })).json;
    assert.equal(settings.role, "owner");
    assert.equal(settings.settings.find((s) => s.key === "BYD_PRICE_KWH").value, "0.19");
    assert.equal((await app.request(`/api/history/${VIN}`, { cookie })).json.snapshots, 40);
    assert.equal((await app.request(`/api/vehicles/${VIN}?refresh=1`, { cookie })).status, 200);
    assert.deepEqual(byd.log.logins, [], "the saved BYD session was reused");
    await app.stop();

    const first = tree(path.join(dir, "data"));
    app = await startApp(dir, byd);
    assert.deepEqual(tree(path.join(dir, "data")), first);
    assert.equal((await app.request("/api/settings", { cookie })).status, 200, "still signed in");

    // Cleaning up: no plain password anywhere, history still in both places.
    assert.equal((await app.request("/api/people", { method: "POST", cookie, body: { action: "remove-legacy" } })).json.legacy.present, false);
    const clean = tree(path.join(dir, "data"));
    assert.doesNotMatch(JSON.stringify(clean), /pass\.ana|signToken/);
    assert.ok(clean[`backups/${backup}/history/${VIN}.jsonl`]);
    assert.ok(count(dir) >= 40);
    await app.stop();
    byd.close();
  });

  test("an interrupted upgrade starts over, or finishes", async () => {
    const { dir, byd } = await legacy();
    // Stopped halfway through building the folder and the backup.
    write(dir, `data/users/.new-0123456789abcdef/history/${VIN}.jsonl`, "metade");
    write(dir, "data/backups/.before-multi-user-x/settings.json", "metade");
    write(dir, "data/.upgrade.lock", "999999");
    let app = await startApp(dir, byd);
    await app.stop();
    assert.equal(count(dir), 40);
    assert.equal(readdirSync(path.join(dir, "data/users")).length, 1);
    assert.equal(readdirSync(path.join(dir, "data/backups")).length, 1);
    // Stopped between saving users.json and the last rename.
    const { id } = users(dir).users[0];
    renameSync(mine(dir), path.join(dir, "data/users", `.new-${id}`));
    app = await startApp(dir, byd);
    assert.equal(count(dir), 40);
    assert.ok((await app.login(ANA, "pass.ana")).cookie);
    await app.stop();
    byd.close();
  });

  test("readings the old version saved meanwhile are added, without duplicates", async () => {
    const { dir, byd } = await legacy();
    let app = await startApp(dir, byd);
    await app.stop();
    appendFileSync(path.join(mine(dir), "history", `${VIN}.jsonl`), reading(45)); // recorded by the new version
    appendFileSync(path.join(dir, "data/history", `${VIN}.jsonl`), lines(reading, 40, 43)); // and by the old one
    appendFileSync(path.join(dir, "data/history/events.jsonl"), event(30));
    for (let i = 0; i < 2; i++) {
      app = await startApp(dir, byd);
      await app.stop();
      const t = readFileSync(path.join(mine(dir), "history", `${VIN}.jsonl`), "utf8").trim().split("\n").map((l) => JSON.parse(l).t);
      assert.equal(t.length, 44);
      assert.deepEqual(t, [...new Set(t)].sort((a, b) => a - b));
      const ids = readFileSync(path.join(mine(dir), "history/events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l).id);
      assert.equal(ids.length, 30);
      assert.equal(new Set(ids).size, 30);
    }
    byd.close();
  });

  test("a damaged or missing list of people closes the dashboard instead of letting anyone in", async () => {
    const { dir, byd } = await legacy();
    let app = await startApp(dir, byd);
    await app.stop();
    const good = readFileSync(path.join(dir, "data/users.json"), "utf8");
    for (const bad of [good.slice(0, 40), "{}", null]) {
      if (bad === null) rmSync(path.join(dir, "data/users.json"));
      else writeFileSync(path.join(dir, "data/users.json"), bad);
      app = await startApp(dir, byd);
      assert.equal((await app.login(RUI, "pass.rui")).status, 503);
      await app.stop();
    }
    writeFileSync(path.join(dir, "data/users.json"), good);
    app = await startApp(dir, byd);
    assert.ok((await app.login(ANA, "pass.ana")).cookie);
    await app.stop();
    assert.deepEqual(byd.log.logins, []);
    byd.close();
  });

  test("without the key the history stays and BYD is asked for the password again", async () => {
    const { dir, byd } = await legacy();
    let app = await startApp(dir, byd);
    const { cookie } = await app.login(ANA, "pass.ana");
    await app.stop();
    rmSync(path.join(dir, "outside"), { recursive: true });
    app = await startApp(dir, byd);
    assert.equal((await app.request("/api/settings", { cookie })).status, 401);
    const again = await app.login(ANA, "pass.ana");
    assert.ok(again.cookie, again.text);
    assert.equal(byd.log.logins.length, 1);
    assert.equal((await app.request(`/api/history/${VIN}`, { cookie: again.cookie })).json.snapshots, 40);
    await app.stop();
    byd.close();
  });

  test("a 1033 of one person holds everybody's background logins, not what a person asks for", async () => {
    const { dir, byd } = await legacy({ BYD_COLLECTOR: "1" });
    let app = await startApp(dir, byd);
    const { cookie } = await app.login(ANA, "pass.ana");
    await app.request("/api/people", { method: "POST", cookie, body: { action: "allow", email: RUI } });
    const rui = (await app.login(RUI, "pass.rui")).cookie;
    assert.ok(rui);
    await app.stop();
    // Nobody has a BYD session any more, and BYD has just refused Rui.
    const { users: people } = users(dir);
    for (const u of people) rmSync(path.join(dir, "data/users", u.id, "byd-session"), { force: true });
    const key = md5Hex(`${md5Hex(`${RUI}|${byd.url}|0`)}|${md5Hex("pass.rui")}|v2`);
    write(dir, `data/users/${people[1].id}/byd-login-block.json`, { until: Date.now() + 20 * 60_000, failures: 1, key, message: "1033", code: "1033", endpoint: "/app/account/login" });
    byd.log.logins.length = 0;
    app = await startApp(dir, byd);
    await sleep(12_000); // Ana's own check would run after 5 s
    assert.deepEqual(byd.log.logins, []);
    assert.equal((await app.request(`/api/vehicles/${VIN}?refresh=1`, { cookie })).status, 200);
    await until(() => byd.log.logins.length === 1, "login pedido pela Ana");
    assert.equal(byd.log.logins[0].toLowerCase(), "ana@exemplo.pt");
    await app.stop();
    byd.close();
  });
});
