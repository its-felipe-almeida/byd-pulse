/** Installing on a phone: what Android and the iPhone ask for, open to whoever isn't signed in. */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fakeByd } from "./fake-byd.mjs";
import { startApp, workspace } from "./helpers.mjs";

let app, byd;
before(async () => {
  const dir = workspace();
  byd = await fakeByd({}, dir);
  app = await startApp(dir, byd);
});
after(async () => {
  await app?.stop();
  byd?.close();
});

const get = (route) => fetch(app.url + route, { redirect: "manual" });

/** Width, height and whether every pixel is opaque, from the header of a PNG. */
async function png(route) {
  const r = await get(route);
  assert.deepEqual([r.status, r.headers.get("content-type")], [200, "image/png"], route);
  const b = Buffer.from(await r.arrayBuffer());
  return { size: `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`, opaque: b[25] === 2 };
}

test("the manifest has what a browser needs to install the app", async () => {
  const m = await (await get("/manifest.webmanifest?lang=pt")).json();
  assert.deepEqual([m.name, m.id, m.start_url, m.scope, m.display], ["BYD Pulse", "/home", "/home", "/", "standalone"]);
  const icons = m.icons.filter((i) => i.type === "image/png");
  for (const purpose of [undefined, "maskable"]) assert.deepEqual(icons.filter((i) => i.purpose === purpose).map((i) => i.sizes), ["192x192", "512x512"]);
  for (const icon of icons) {
    const file = await png(icon.src);
    assert.equal(file.size, icon.sizes, icon.src);
    // Android cuts these itself, so a transparent corner would show.
    if (icon.purpose) assert.ok(file.opaque, icon.src);
  }
});

test("the page that explains it opens without signing in, with the iPhone's icon", async () => {
  const r = await get("/install");
  const html = await r.text();
  assert.equal(r.status, 200);
  assert.match(html, /Install BYD Pulse/);
  assert.match(html, /name="(apple-)?mobile-web-app-capable" content="yes"/);
  const icon = /<link rel="apple-touch-icon" href="([^"]+)"/.exec(html)[1];
  // The iPhone paints a transparent corner black.
  assert.deepEqual(await png(icon.replaceAll("&amp;", "&")), { size: "180x180", opaque: true });
});
