import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { fakeByd } from "./fake-byd.mjs";
import { startApp, workspace } from "./helpers.mjs";
import { checkFirebase, verdict } from "../src/lib/integrations/firebase.ts";

const CONFIG = { apiKey: "AIzaTESTE", projectId: "teste", appId: "1:123:web:abc", measurementId: "G-TESTE" };
const APP = { appId: CONFIG.appId, projectId: "teste", measurementId: "G-TESTE" };
const refused = (reason) => ({ error: { message: "segredo da Google", details: [{ reason }] } });

test("Firebase: ok only when Google knows the app and the measurement ID is its own", () => {
  assert.deepEqual(verdict(200, APP, CONFIG), { state: "ok", problem: null });
  for (const [change, says] of [[{ appId: "outra" }, /APP_ID/], [{ projectId: "outro" }, /PROJECT_ID/], [{ measurementId: "G-OUTRO" }, /MEASUREMENT_ID/], [{ measurementId: undefined }, /não está ligado/]]) {
    const v = verdict(200, { ...APP, ...change }, CONFIG);
    assert.equal(v.state, "error");
    assert.match(v.problem, says);
  }
  assert.equal(verdict(200, null, CONFIG).state, "error");
});

test("Firebase: a refusal says what to change, and an answer that never came is not an error", () => {
  assert.match(verdict(400, refused("API_KEY_INVALID"), CONFIG).problem, /API_KEY/);
  assert.match(verdict(403, refused("API_KEY_HTTP_REFERRER_BLOCKED"), CONFIG).problem, /outros endereços/);
  assert.match(verdict(404, null, CONFIG).problem, /APP_ID/);
  for (const body of [refused("OUTRO"), refused("<b>"), { error: { details: "x" } }, null]) {
    const v = verdict(403, body, CONFIG);
    assert.equal(v.state, "error");
    assert.doesNotMatch(v.problem, /segredo|<b>/);
  }
  for (const status of [429, 500, 503]) assert.equal(verdict(status, null, CONFIG).state, "unknown");
});

test("Firebase: the request carries the key in a header and this dashboard's address, and nothing is asked when values are missing", async () => {
  const real = globalThis.fetch;
  const calls = [];
  try {
    globalThis.fetch = async (url, init) => (calls.push([String(url), init]), Response.json(APP));
    assert.equal((await checkFirebase("https://painel.exemplo", {}, ["a", "b", "c", "d"])).state, "off");
    const partial = await checkFirebase("https://painel.exemplo", CONFIG, ["NEXT_PUBLIC_FIREBASE_APP_ID"]);
    assert.equal(partial.state, "error");
    assert.match(partial.problem, /Falta NEXT_PUBLIC_FIREBASE_APP_ID/);
    assert.equal(calls.length, 0);
    assert.equal((await checkFirebase("https://painel.exemplo", CONFIG, [])).state, "ok");
    assert.doesNotMatch(calls[0][0], /AIza/);
    assert.equal(calls[0][1].headers.Referer, "https://painel.exemplo/");
    globalThis.fetch = async () => { throw new Error("sem rede"); };
    assert.equal((await checkFirebase("https://painel.exemplo", CONFIG, [])).state, "unknown");
  } finally {
    globalThis.fetch = real;
  }
});

// The page's own route, with a dashboard that is running.
const ANA = "ana@exemplo.pt", RUI = "rui@exemplo.pt";
let dir, byd, app;
before(async () => {
  dir = workspace();
  // No request leaves for Google, whatever this build was configured with.
  const mock = path.join(dir, "google.mjs");
  writeFileSync(mock, 'const real = globalThis.fetch; globalThis.fetch = (u, i) => (String(u).startsWith("https://firebase.googleapis.com/") ? Promise.reject(new Error("teste")) : real(u, i));');
  byd = await fakeByd({ [ANA]: { password: "pass.ana", cars: { LGXAAAAAAAAAAAAA1: { soc: 41, lat: 38.1, marker: "A" } } }, [RUI]: { password: "pass.rui", cars: { LGXBBBBBBBBBBBBB2: { soc: 62, lat: 41.2, marker: "B" } } } }, dir);
  app = await startApp(dir, byd, { NODE_OPTIONS: `--import ${mock}` });
});
after(async () => {
  await app?.stop();
  byd?.close();
});

test("only the administrator sees the state of the integrations", async () => {
  const ana = (await app.login(ANA, "pass.ana")).cookie;
  assert.equal((await app.request("/api/people", { method: "POST", cookie: ana, body: { action: "allow", email: RUI } })).status, 200);
  const rui = (await app.login(RUI, "pass.rui")).cookie;
  assert.equal((await app.request("/api/integrations")).status, 401);
  assert.equal((await app.request("/api/integrations", { cookie: rui })).status, 403);
  const r = await app.request("/api/integrations", { cookie: ana });
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.json.firebase).sort(), ["checkedAt", "problem", "state"]);
  assert.ok(["off", "error", "unknown"].includes(r.json.firebase.state));
  assert.doesNotMatch(r.text, /AIza/);
});
