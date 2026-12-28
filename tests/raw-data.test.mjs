import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { plainByCode, plainError } from "../src/lib/byd/plain-error.ts";
import { ADMIN_FIELDS, NAMED, SHOWN, visibleEvent, visibleOverview, visibleVehicles } from "../src/lib/byd/visible.ts";
import { isLocationReply } from "../src/lib/live/location.ts";
import { bydMinutesLeft, chargeLimit, chargeStatus } from "../src/lib/format.ts";
import { sampleOverview } from "./sample-car.mjs";

const read = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
const home = readdirSync(new URL("../src/components/home/", import.meta.url)).map((f) => `components/home/${f}`);
const cards = home.map(read).join("\n");
const pages = [...home, "components/dashboard.tsx", "components/hero.tsx", "components/charge-eta.tsx", "components/nav.tsx", "lib/format.ts"].map(read).join("\n");
const full = () => {
  const d = sampleOverview("VIN");
  Object.assign(d.realtime, { secretField: "BRUTO" });
  Object.assign(d.charging, { secretField: "BRUTO", smart: { evSocLimit: 80, other: "BRUTO" } });
  Object.assign(d.gps, { secretField: "BRUTO" });
  d.vehicle = { ...d.vehicle, secretField: "BRUTO" };
  return d;
};

test("the administrator gets every field, other people only what the cards show", () => {
  const all = visibleOverview(true, full());
  assert.deepEqual(all, { ...full(), fetchedAt: all.fetchedAt, realtime: all.realtime, gps: all.gps, energy: all.energy, charging: all.charging, notifications: all.notifications, allData: true });
  assert.match(JSON.stringify(all), /BRUTO/);
  const some = visibleOverview(false, full());
  assert.equal(some.allData, undefined);
  assert.doesNotMatch(JSON.stringify(some), /BRUTO|selfGraph|autoModelGraph/);
  assert.equal(chargeLimit(some.realtime, some.charging), 80);
  assert.equal(chargeStatus(some.realtime, some.charging), "charging");
  assert.equal(bydMinutesLeft(some.realtime, some.charging), 95);
  assert.doesNotMatch(JSON.stringify(visibleVehicles(false, [full().vehicle])), /BRUTO/);
});

test("sections BYD did not send stay empty", () => {
  const none = { ...full(), realtime: null, gps: null, energy: null, charging: null, maintenance: null, notifications: null };
  const r = visibleOverview(false, none);
  for (const k of ["realtime", "gps", "energy", "charging", "maintenance", "notifications"]) assert.equal(r[k], null, k);
});

test("a live event does not bring the other fields back", () => {
  const ev = { event: "vehicleInfo", changes: [], patch: { realtime: { elecPercent: 50, secretField: "BRUTO" } } };
  assert.deepEqual(visibleEvent(false, ev).patch, { realtime: { elecPercent: 50 } });
  assert.equal(visibleEvent(true, ev), ev);
});

test("events go without BYD's payload, except to the administrator", () => {
  const push = { id: 1, event: "remoteControl", changes: [], raw: { data: { respondData: { data: { latitude: 1, secretField: "BRUTO" } } } } };
  const seen = visibleEvent(false, push);
  assert.deepEqual(seen, { id: 1, event: "remoteControl", changes: [], location: true });
  assert.ok(isLocationReply(push) && isLocationReply(seen), "still called a location, not a command");
  const command = visibleEvent(false, { event: "remoteControl", changes: [], raw: { data: {} } });
  assert.equal(isLocationReply(command), false);
});

test("diagnostics and codes in events are only for the administrator", () => {
  const change = (key) => ({ section: "realtime", key, from: 1, to: 2 });
  for (const event of ["mqtt-connected", "mqtt-error", "encrypted", "newPush"]) {
    const ev = { event, summary: "MQTT: x", changes: [], raw: {} };
    assert.equal(visibleEvent(false, ev), null, event);
    assert.equal(visibleEvent(true, ev), ev);
  }
  const seen = visibleEvent(false, { event: "newPush", level: "info", changes: [change("elecPercent"), change("gl")], patch: { realtime: { elecPercent: 2 } } });
  assert.deepEqual([seen.event, seen.changes.map((c) => c.key)], ["vehicleInfo", ["elecPercent"]]);
  const told = { en: "Checking the car failed: code=6002", pt: "Falha: code=6002", plain: { en: "The car didn't answer.", pt: "O carro não respondeu." } };
  assert.deepEqual(visibleEvent(false, { event: "poll-error", level: "error", changes: [], summary: told }).summary, told.plain);
  // Stored before the server kept both languages.
  const failed = visibleEvent(false, { event: "poll-error", level: "error", changes: [], summary: "Falha na consulta ao carro: /vehicleInfo/x: code=6002 abc (Veículo inacessível (dormindo ou sem sinal))" });
  assert.equal(failed.summary, "Falha na consulta ao carro: O carro não respondeu: está em repouso ou sem sinal.");
});

test("every change with a name in the pages is sent, and only those", () => {
  const live = read("components/live.tsx");
  const fields = [.../const FIELDS[^]*?\n};/.exec(live)[0].matchAll(/^  (\w+): \[pair/gm)].map((m) => m[1]);
  const halves = [...read("lib/live/pairs.ts").matchAll(/(?:hour|minute): "(\w+)"/g)].map((m) => m[1]);
  assert.ok(fields.length > 40 && halves.length === 8);
  // connectState says nothing about the cable and never counts as a change (live/bus.ts).
  assert.deepEqual([...NAMED].sort(), [...fields, ...halves].filter((k) => k !== "connectState").sort());
});

test("errors other people read have no codes, addresses or names of services", () => {
  for (const code of ["1001", "1033", "3008", "6002", "6051", "8002", "9999", "http_502"]) assert.doesNotMatch(Object.values(plainByCode(code)).join(), /code|HTTP|\/\w+\/|\d/);
  const told = { ...plainByCode("6051"), en: "/control/getGps: code=6051", plain: plainByCode("6051") };
  assert.deepEqual(plainError(told), plainByCode("6051"));
  // The rest is as it was stored before the server kept both languages.
  for (const [error, plain] of [
    ["/control/getGps: code=6051 x (Sem sinal de GPS)", /sem sinal de GPS/],
    ["/vehicleInfo/a/b: code=9999 whatever", /não respondeu como esperado/],
    ["HTTP 502 em /app/x", /não respondeu como esperado/],
    ["fetch failed: ECONNRESET (não foi possível falar com o servidor da BYD)", /Não foi possível falar/],
    ["Falha no login BYD: code=1033 Rede ocupada | A BYD está a limitar os logins desta conta. Espera alguns minutos. (o painel só volta a tentar o login às 14:05, para não ser bloqueado pela BYD)", /às 14:05\.$/],
    ["Falha no login BYD: code=3008 x | A BYD recusou o e-mail ou a palavra-passe. Confirma-os na página de login.", /^A BYD recusou/],
  ]) {
    assert.match(plainError(error), plain);
    assert.doesNotMatch(plainError(error), /code=|HTTP|\/\w+\/|ECONN/);
  }
  const travel = "O Modo Viagem está ligado, por isso o painel não lê o carro sozinho.";
  assert.equal(plainError(travel), travel);
  assert.deepEqual(visibleOverview(false, { ...full(), errors: { gps: "/a/b: code=1 z" } }).errors, { gps: "A BYD não respondeu como esperado. Tenta de novo mais tarde." });
});

test("every field the cards read is sent to everybody", () => {
  const sent = { rt: SHOWN.realtime, ch: SHOWN.charging, gps: SHOWN.gps, cum: SHOWN.cumulative, near: SHOWN.nearest, vehicle: SHOWN.vehicle, m: SHOWN.notifications, r: SHOWN.maintenance };
  let found = 0;
  for (const [name, keys] of Object.entries(sent)) {
    // m and r are short names used for other things outside the cards.
    const source = name === "m" || name === "r" ? cards : pages;
    for (const [, field] of source.matchAll(new RegExp(`(?<![\\w.])${name}\\??\\.([a-zA-Z_]\\w*)`, "g"))) {
      if (name === "r" && !field.includes("_")) continue; // also the name of a fetch answer
      if (ADMIN_FIELDS.includes(field)) continue;
      assert.ok(keys.includes(field), `${name}.${field} is read by a card and missing in SHOWN`);
      found++;
    }
  }
  assert.ok(found > 60, `only ${found} fields found`);
  // Fields named in lists (doors, tyres, seats), found through the sample car.
  const sample = sampleOverview("VIN").realtime;
  for (const key of Object.keys(sample)) if (pages.includes(`"${key}"`)) assert.ok(SHOWN.realtime.includes(key), key);
});
