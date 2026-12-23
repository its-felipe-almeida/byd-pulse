/** The time of the next automatic reading, shown in Agora. */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { isDue, nextCronReading } from "../src/lib/cloud/pace.ts";
import { fakeByd } from "./fake-byd.mjs";
import { startApp, until, workspace } from "./helpers.mjs";

const MIN = 60_000, T = 1_800_000_000_000;
const ANA = "ana@exemplo.pt", CAR = "LGXAAAAAAAAAAAAA1";
const accounts = { [ANA]: { password: "pass.ana", cars: { [CAR]: { soc: 41, lat: 38.1, marker: "MARCA" } } } };
let dir, byd, app, ana;
const next = async () => (await app.request(`/api/history/${CAR}`, { cookie: ana })).json.collector.next;
const near = (at, minutes) => assert.ok(Math.abs(at - Date.now() - minutes * MIN) < 20_000, `${(at - Date.now()) / MIN} min`);

before(async () => {
  dir = workspace();
  byd = await fakeByd(accounts, dir);
  app = await startApp(dir, byd, { BYD_USERNAME: ANA });
});
after(async () => {
  await app?.stop();
  byd?.close();
});

test("cloud: the time shown is the first cron call that would read the car", () => {
  for (const every of [5, 7, 30, 60]) for (const lag of [0, 8_000, 80_000]) for (const seen of [1, 4, 9, 33]) {
    const nextAt = T + lag + every * MIN;
    // The last call the page's server knows of, and the calls that come after it.
    const calls = Array.from({ length: 30 }, (_, i) => T + i * 5 * MIN);
    const now = T + seen * MIN;
    const last = calls.findLast((c) => c <= now);
    if (isDue(nextAt, last)) continue;
    assert.equal(nextCronReading(nextAt, last, now), calls.find((c) => c > last && isDue(nextAt, c)), `${every} min, ${lag} ms, visto aos ${seen}`);
  }
});

test("cloud: being read now, asked for by a person, and overdue", () => {
  assert.equal(nextCronReading(T, T + 1000, T + MIN), T + 1000, "a call just now, still reading");
  assert.equal(nextCronReading(0, T, T + MIN), T + 5 * MIN, "Reiniciar recolha: the next call");
  assert.equal(nextCronReading(T - 60 * MIN, T, T + 12 * MIN), T + 15 * MIN, "never a time already past");
});

test("computer: the time of the collector's own timer, 30 minutes parked and 5 while charging", async () => {
  ana = (await app.login(ANA, "pass.ana")).cookie;
  await until(async () => (await next())?.at > Date.now() + 10 * MIN, "primeira leitura");
  const parked = await next();
  assert.equal(parked.state, "on");
  near(parked.at, 30);
  accounts[ANA].cars[CAR].realtime = { chargingState: 1 };
  accounts[ANA].cars[CAR].charging = { chargingState: 1 };
  await app.request("/api/settings", { method: "POST", cookie: ana, body: { action: "restart-collector" } });
  near((await next()).at, 5 / 60);
  await until(async () => (await next()).at > Date.now() + MIN, "leitura durante a carga");
  near((await next()).at, 5);
});

test("computer: says when it is paused or off", async () => {
  byd.log.refuse = () => true;
  accounts[ANA].tokens.encryToken = "0000000000000000";
  await app.request(`/api/vehicles/${CAR}?refresh=1`, { cookie: ana });
  assert.deepEqual(await next(), { state: "paused", at: null });
  await app.request("/api/settings", { method: "PUT", cookie: ana, body: { changes: { BYD_COLLECTOR: "0" } } });
  assert.deepEqual(await next(), { state: "off", at: null });
});
