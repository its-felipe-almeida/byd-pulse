/** The room Home keeps on a phone for the texts that come with the car's data. */
import assert from "node:assert/strict";
import test from "node:test";
import { HERO_BOOT, saveHeroHeight } from "../src/components/hero-boot.ts";

/** Runs the script as a browser would, with a window of this width and what was saved. */
function room(width, saved) {
  let height = null;
  new Function("localStorage", "innerWidth", "document", HERO_BOOT)({ getItem: () => saved }, width, { documentElement: { style: { setProperty: (_, v) => (height = v) } } });
  return height;
}

test("the height of the last time is used only on a window of the same width", () => {
  let saved = null;
  Object.assign(globalThis, { innerWidth: 390, localStorage: { setItem: (_, v) => (saved = v) } });
  saveHeroHeight(283.6);
  assert.equal(room(390, saved), "284px");
  assert.equal(room(844, saved), null);
});

test("nothing saved, or something wrong, leaves the usual height", () => {
  for (const saved of [null, "", "390", "390:", "390:x", "390:-5", "390:9999"]) assert.equal(room(390, saved), null, String(saved));
});
