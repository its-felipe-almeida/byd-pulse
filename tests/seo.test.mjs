/** What search engines and shared links get: the public page in both languages, and nothing else. */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { browserLang, pickLang } from "../src/lib/i18n/lang.ts";
import { SITE } from "../src/lib/site.ts";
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

// Node's fetch adds "accept-language: *", which asks for no language in particular, like a search engine.
const get = async (route, headers = {}) => {
  const r = await fetch(app.url + route, { redirect: "manual", headers });
  const to = r.headers.get("location");
  return { status: r.status, headers: r.headers, to: to && new URL(to, app.url).pathname + new URL(to, app.url).search, html: await r.text() };
};
const PT = { "accept-language": "pt-PT,pt;q=0.9,en;q=0.8" };
const EN = { "accept-language": "en-GB,en;q=0.9" };

test("the browser's language is read by preference", () => {
  for (const [accept, lang] of [["pt-BR,pt;q=0.9,en;q=0.8", "pt"], ["en;q=0.5, pt;q=0.7", "pt"], ["fr,en;q=0.8,pt;q=0.7", "en"], ["fr,pt;q=0.4", "pt"], ["pt;q=0", "en"], ["*", "en"], ["", "en"], [null, "en"]]) assert.equal(browserLang(accept), lang, String(accept));
  assert.equal(pickLang("en", "pt"), "en");
  assert.equal(pickLang("xx", "pt"), "pt");
});

test("each language has an address, complete for search engines and shared links", async () => {
  const title = { en: "Charges, trips and costs of your BYD", pt: "Cargas, viagens e custos do teu BYD" };
  for (const [route, lang, locale, words] of [["/", "en", "en-GB", /It(&#x27;|')s free/], ["/pt", "pt", "pt-PT", /É grátis/]]) {
    // A browser gets the tags later in the page; a bot that doesn't run scripts must find them in <head>.
    const { status, html, headers } = await get(route, { "user-agent": "facebookexternalhit/1.1" });
    assert.equal(status, 200);
    assert.equal(headers.get("x-robots-tag"), null);
    assert.match(html, new RegExp(`<html lang="${locale}"`));
    assert.match(html, words);
    const head = html.slice(0, html.indexOf("</head>"));
    const has = (tag) => assert.ok(head.includes(tag), `${route}: ${tag}`);
    has(`<title>${title[lang]} · BYD Pulse</title>`);
    has(`<link rel="canonical" href="${SITE}${route === "/" ? "" : route}"/>`);
    has(`<link rel="alternate" hrefLang="en" href="${SITE}"/>`);
    has(`<link rel="alternate" hrefLang="pt" href="${SITE}/pt"/>`);
    has(`<link rel="alternate" hrefLang="x-default" href="${SITE}"/>`);
    has(`<meta property="og:title" content="BYD Pulse · ${title[lang]}"/>`);
    has(`<meta property="og:locale" content="${locale.replace("-", "_")}"/>`);
    has(`<meta property="og:image" content="${SITE}/share-${lang}.jpg"/>`);
    has('<meta name="twitter:card" content="summary_large_image"/>');
    assert.equal(head.match(/<title>/g).length, 1);
    assert.equal(head.match(/<meta name="description"/g).length, 1);
    assert.match(head, /<meta name="robots" content="index, follow/);
    assert.doesNotMatch(html, /noindex/);
    const data = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/.exec(html)[1]);
    assert.deepEqual(data["@graph"].map((x) => x["@type"]), ["WebSite", "WebApplication"]);
    assert.equal(data["@graph"][1].inLanguage, locale);
    const picture = await fetch(`${app.url}/share-${lang}.jpg`, { redirect: "manual" });
    assert.deepEqual([picture.status, picture.headers.get("content-type")], [200, "image/jpeg"]);
  }
});

test("a visitor gets the language saved in the browser or, without one, the browser's own", async () => {
  const cases = [
    ["/", PT, "/pt"],
    ["/?utm_source=x", PT, "/pt?utm_source=x"],
    ["/", EN, null],
    ["/pt", EN, null], // a link in Portuguese
    ["/pt", {}, null],
    ["/", { ...EN, cookie: "byd_lang=pt" }, "/pt"],
    ["/pt", { ...PT, cookie: "byd_lang=en" }, "/"],
    ["/", { ...PT, cookie: "byd_lang=en" }, null],
    ["/", { ...PT, cookie: "byd_session=over" }, "/pt"],
    ["/", { ...PT, cookie: session }, "/pt"],
    ["/pt", { cookie: session }, null],
    ["/login", { cookie: session }, "/home"],
  ];
  for (const [route, headers, to] of cases) {
    const r = await get(route, headers);
    assert.deepEqual([r.status, r.to], to ? [307, to] : [200, null], `${route} ${JSON.stringify(headers)}`);
  }
  assert.match((await get("/login", PT)).html, /Entrar no BYD Pulse/);
  assert.match((await get("/login", { ...PT, cookie: "byd_lang=en" })).html, /Sign in to BYD Pulse/);
  assert.match((await get("/settings", { ...PT, cookie: session })).html, /<title>Definições · BYD Pulse<\/title>/);
});

test("the public page opens for whoever is signed in too, and leads to the dashboard", async () => {
  const link = (html, to) => new RegExp(`<a class="btn btn-lg" href="${to}"`).test(html);
  for (const [route, words] of [["/", /Open the dashboard/], ["/pt", /Abrir o painel/]]) {
    const inside = await get(route, { cookie: session });
    assert.deepEqual([inside.status, link(inside.html, "/home"), link(inside.html, "/login"), words.test(inside.html)], [200, true, false, true], route);
    // Neither an old session nor a header of the visitor's own counts.
    for (const headers of [{}, { cookie: "byd_session=over" }, { "x-byd-signed-in": "1" }]) {
      const outside = await get(route, headers);
      assert.deepEqual([outside.status, link(outside.html, "/home"), link(outside.html, "/login")], [200, false, true], `${route} ${JSON.stringify(headers)}`);
    }
  }
});

test("on a computer, the public page says that the country can be chosen, not that it is only for Portugal", async () => {
  for (const [route, words] of [["/", /You choose the country/], ["/pt", /Escolhes o país/]]) {
    const { html } = await get(route);
    assert.match(html, words, route);
    assert.doesNotMatch(html, /Portugal/, route);
  }
});

test("nothing but the public page may be kept by search engines", async () => {
  for (const route of ["/login", "/install", "/home", "/history", "/events", "/settings", "/admin", "/api/vehicles", "/api/auth/login"])
    for (const headers of [{}, { cookie: session }]) assert.equal((await get(route, headers)).headers.get("x-robots-tag"), "noindex", route);
  assert.match((await get("/nothing-here", { cookie: session })).html, /noindex/);

  const robots = await get("/robots.txt");
  assert.equal(robots.status, 200);
  assert.match(robots.html, /Allow: \/\nDisallow: \/api\/\n/);
  assert.ok(robots.html.includes(`Sitemap: ${SITE}/sitemap.xml`));
  const map = await get("/sitemap.xml");
  assert.equal(map.status, 200);
  assert.deepEqual([...map.html.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]), [`${SITE}/`, `${SITE}/pt`]);
});
