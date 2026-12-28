/** The photo of the range card: chosen by the server, asked for early only by Home, and never twice in a row. */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { photoBoot, pickPhoto } from "../src/components/scene-photo.ts";
import { fakeByd } from "./fake-byd.mjs";
import { startApp, workspace } from "./helpers.mjs";

let app, byd, session;
before(async () => {
  const dir = workspace();
  byd = await fakeByd({ "ana@example.com": { password: "pw-ana", cars: { VINANA00000000001: { soc: 50, lat: 38.7 } } } }, dir);
  app = await startApp(dir, byd);
  session = `byd_session=${(await app.login("ana@example.com", "pw-ana")).cookie}`;
});
after(async () => {
  await app?.stop();
  byd?.close();
});

const open = async (route, { photo, dest = "document" } = {}) => {
  const r = await fetch(app.url + route, { redirect: "manual", headers: { cookie: session + (photo === undefined ? "" : `; byd_photo=${photo}`), "sec-fetch-dest": dest } });
  assert.equal(r.status, 200);
  const html = await r.text();
  const early = [...html.matchAll(/<link rel="preload"[^>]*as="image"[^>]*>/g)].map((m) => m[0]);
  const [, list, first] = /\}\)\}\)\((\["[^\]]+\]),(\d+)\)<\/script>/.exec(html) ?? /\}\)\(?(\["[^\]]+\]),(\d+)\)<\/script>/.exec(html);
  return { early, photos: JSON.parse(list), first: Number(first) };
};

test("Home asks early for the photo it will show, with high priority", async () => {
  for (const photo of [0, 3, 9]) {
    const { early, photos, first } = await open("/home", { photo });
    assert.equal(first, photo);
    assert.equal(early.length, 1);
    assert.ok(early[0].includes(`href="${photos[photo]}"`));
    assert.match(early[0], /fetchpriority="high"/i);
    assert.equal((await fetch(app.url + photos[photo])).headers.get("content-type"), "image/webp");
  }
});

test("pages without the photo, and moving inside the app, don't ask for it", async () => {
  assert.equal((await open("/history", { photo: 3 })).early.length, 0);
  assert.equal((await open("/home", { photo: 3, dest: "empty" })).early.length, 0);
});

test("a missing or wrong cookie gives any photo of the list", () => {
  for (const saved of [undefined, "", "10", "-1", "1.5", "x", "9999"]) {
    const i = pickPhoto(saved, 10);
    assert.ok(Number.isInteger(i) && i >= 0 && i < 10, String(saved));
  }
  assert.equal(pickPhoto("7", 10), 7);
});

test("the next photo is never the same, also when an app left for five minutes comes back", () => {
  for (let first = 0; first < 3; first++) {
    for (let n = 0; n < 30; n++) {
      let now = 0, seen, hear;
      const document = { documentElement: { style: { setProperty: (_, v) => (seen = v) } }, addEventListener: (_, f) => (hear = f), hidden: false, cookie: "" };
      new Function("document", "location", "Date", photoBoot(["/a", "/b", "/c"], first))(document, { protocol: "https:" }, { now: () => now });
      const url = (i) => `url("${["/a", "/b", "/c"][i]}")`;
      const next = () => Number(/^byd_photo=(\d); .*; secure$/.exec(document.cookie)[1]);
      assert.equal(seen, url(first));
      const second = next();
      assert.notEqual(second, first);
      const leave = (ms) => { document.hidden = true; now += 1000; hear(); document.hidden = false; now += ms; hear(); };
      leave(60_000);
      assert.equal(seen, url(first));
      leave(300_000);
      assert.equal(seen, url(second));
      assert.notEqual(next(), second);
    }
  }
});
