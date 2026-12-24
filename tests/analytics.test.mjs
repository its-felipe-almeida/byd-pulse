import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { EVENTS, clean, cleanPage, settingName } from "../src/lib/analytics/events.ts";
import { analyticsCode } from "../src/lib/analytics/person.ts";
import { SETTINGS } from "../src/lib/settings/schema.ts";

const SECRETS = { vin: "LGXAAAAAAAAAAAAA1", plate: "AA-00-AA", lat: "38.71234", email: "ana@exemplo.pt", message: "Erro no carro LGXAAAAAAAAAAAAA1" };

test("only the listed parameters and values leave, for every event", () => {
  for (const [name, allowed] of Object.entries(EVENTS)) {
    // Personal data as extra parameters, and as the value of each real one.
    assert.deepEqual(clean(name, SECRETS), { name, params: {} });
    for (const key of Object.keys(allowed)) for (const bad of [...Object.values(SECRETS), 41, { a: 1 }, null]) assert.deepEqual(clean(name, { [key]: bad }).params, {});
    const good = Object.fromEntries(Object.entries(allowed).map(([k, values]) => [k, values[0]]));
    assert.deepEqual(clean(name, { ...SECRETS, ...good }).params, good);
  }
  assert.equal(clean("outro", SECRETS), null);
  assert.equal(clean("toString"), null);
});

test("names and values fit the limits of Google Analytics", () => {
  for (const [name, allowed] of Object.entries(EVENTS)) {
    assert.match(name, /^[a-z][a-z_]{0,39}$/);
    assert.doesNotMatch(name, /^(ga|google|firebase|gtag)_/);
    for (const [key, values] of Object.entries(allowed)) {
      assert.match(key, /^[a-z][a-z_]{0,39}$/);
      for (const v of values) assert.ok(v.length <= 100);
    }
  }
});

test("a page is sent by its own address and title, never the real ones", () => {
  const at = "https://painel.exemplo";
  assert.deepEqual(cleanPage(at, "/history/"), { page_location: `${at}/history`, page_title: "Histórico" });
  for (const path of [`/${SECRETS.vin}`, `/home/${SECRETS.email}`, "/constructor", "/"]) assert.deepEqual(cleanPage(at, path), { page_location: `${at}/other`, page_title: "Outra" });
});

test("every setting of Definições has a name, and the account ones have none", () => {
  for (const s of SETTINGS) assert.equal(settingName(s.key) !== null, s.section !== "account", s.key);
});

test("no link carries a position, because Google Analytics can record the links that leave the site", () => {
  const dir = new URL("../src/components/", import.meta.url);
  for (const f of readdirSync(dir)) assert.doesNotMatch(readFileSync(new URL(f, dir), "utf8"), /href=\{[^}]*(google\.com\/maps|directions\()/, f);
});

test("the code of a person is fixed, differs between people and does not show the account's id", () => {
  const [a, b] = ["0123456789abcdef", "0123456789abcdee"];
  assert.match(analyticsCode(a), /^[a-f0-9]{12}$/);
  assert.equal(analyticsCode(a), analyticsCode(a));
  assert.notEqual(analyticsCode(a), analyticsCode(b));
  assert.ok(!a.includes(analyticsCode(a)));
});
