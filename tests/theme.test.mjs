/** The theme: what the script in <head> decides, and that no colour is missing from the dark one. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { PAGE_COLOR, THEME_BOOT } from "../src/components/theme-boot.ts";
import { ROOT } from "./helpers.mjs";

/** Runs the script as a browser would, with a system theme and what this browser had saved. */
function browser(systemDark, saved) {
  const store = new Map(saved ? [["byd-theme", saved]] : []);
  const heard = {};
  const system = { matches: systemDark, addEventListener: (_, f) => (heard.system = f) };
  const html = { dataset: {} };
  const window = {};
  const metas = [];
  new Function("document", "matchMedia", "localStorage", "window", "addEventListener", THEME_BOOT)(
    { documentElement: html, createElement: () => ({}), head: { appendChild: (m) => metas.push(m) } },
    () => system,
    { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) },
    window,
    (name, f) => (heard[name] = f),
  );
  const seen = () => [html.dataset.theme, html.dataset.themeChoice, metas[0].content];
  return { store, heard, system, choose: window.bydTheme, seen };
}

test("without a choice, the theme is the system's and follows it", () => {
  const b = browser(true);
  assert.deepEqual(b.seen(), ["dark", "system", PAGE_COLOR.dark]);
  b.system.matches = false;
  b.heard.system();
  assert.deepEqual(b.seen(), ["light", "system", PAGE_COLOR.light]);
});

test("a choice wins over the system, is remembered and reaches the other tabs", () => {
  const b = browser(false);
  b.choose("dark");
  assert.deepEqual(b.seen(), ["dark", "dark", PAGE_COLOR.dark]);
  assert.equal(browser(false, b.store.get("byd-theme")).seen()[0], "dark");
  b.store.set("byd-theme", "light");
  b.heard.storage();
  assert.equal(b.seen()[1], "light");
  b.choose("system");
  assert.equal(b.store.has("byd-theme"), false);
  assert.equal(browser(false, "purple").seen()[1], "system");
});

test("the dark theme gives its own value to every colour of the light one", () => {
  const css = readFileSync(path.join(ROOT, "src/app/globals.css"), "utf8");
  const names = (selector) => new Set([...css.slice(css.indexOf(`${selector} {`)).split("}")[0].matchAll(/^\s+(--[\w-]+):/gm)].map((m) => m[1]));
  const light = names(".on-theme");
  assert.ok(light.size > 30);
  assert.deepEqual([...light].filter((n) => !names('[data-theme="dark"] .on-theme').has(n)), []);
  assert.match(css, new RegExp(`--page: ${PAGE_COLOR.dark};`));
});
