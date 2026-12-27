/** English and Portuguese: no text of the pages may exist in only one of them, and the choice is kept. */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import ts from "typescript";
import { cleanNumber } from "../src/components/number-input.ts";
import { i18n, problem } from "../src/lib/i18n/index.ts";
import { serverText } from "../src/lib/i18n/server-text.ts";
import { fakeByd } from "./fake-byd.mjs";
import { ROOT, startApp, workspace } from "./helpers.mjs";

const files = (dir, ext) =>
  readdirSync(path.join(ROOT, dir), { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && ext.test(f.name))
    .map((f) => path.relative(ROOT, path.join(f.parentPath, f.name)));
const parse = (file) => ts.createSourceFile(file, readFileSync(path.join(ROOT, file), "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
const walk = (node, fn) => {
  if (fn(node) !== false) ts.forEachChild(node, (c) => walk(c, fn));
};
const where = (sf, node) => `${sf.fileName}:${sf.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
const isText = (n) => ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateExpression(n);
const inner = (n) => n.getText().slice(1, -1);
/** t("English", "Português") or pair("English", "Português"). */
const isPair = (n) => ts.isCallExpression(n) && /^(.+\.)?(t|pair)$/.test(n.expression.getText()) && n.arguments.length === 2;
/** The fixed words of a text, without the parts that change. */
const words = (n) => (ts.isTemplateExpression(n) ? [n.head.text, ...n.templateSpans.map((s) => s.literal.text)].join(" ") : n.text);

const PAGES = [...files("src/components", /\.tsx?$/), ...files("src/app", /\.tsx$/)];
const PORTUGUESE = /[ãõçáéíóúâêôàÃÕÇÁÉÍÓÚÂÊÔÀ]|\b(de|do|da|dos|das|em|que|para|com|sem|uma|não|ou|os|as|carro|painel|agora|erro|falha|leitura|viagem|carga)\b/i;

/** The same in both languages, or not words: names, units, addresses. */
const SAME = /^(BYD Pulse( ·)?|Google Maps|© OpenStreetMap|felipealmeida\.xyz|Firebase Analytics|km|kW|kWh(\/100( ?km)?)?|https:.*|\/kWh|AC|VIN|GPS|[^\p{L}]*)$/u;
/** Text attributes and properties: what is in them is read by people. */
const SHOWN = new Set(["title", "aria-label", "placeholder", "alt", "label", "subtitle", "hint", "small", "sub", "note", "description", "more"]);
/** Kept in a page's state as the server writes them, and translated by say(). */
const CANONICAL = ["src/components/dashboard.tsx", "src/components/history.tsx", "src/components/admin-page.tsx", "src/components/login-form.tsx", "src/components/people-card.tsx", "src/components/settings-page.tsx"];

/** Words that only the Portuguese texts have: found in a text on its own, it was not translated. */
const only = (() => {
  const seen = { en: new Set(), pt: new Set() };
  for (const file of [...PAGES, ...files("src/lib", /\.ts$/)])
    walk(parse(file), (n) => {
      if (isPair(n) && n.arguments.every(isText)) ["en", "pt"].forEach((l, i) => words(n.arguments[i]).toLowerCase().match(/\p{L}{3,}/gu)?.forEach((w) => seen[l].add(w)));
    });
  return new Set([...seen.pt].filter((w) => !seen.en.has(w)));
})();
const portuguese = (text) => PORTUGUESE.test(text) || (text.toLowerCase().match(/\p{L}{3,}/gu) ?? []).some((w) => only.has(w));

test("pages have no text in only one language", () => {
  const bad = [];
  for (const file of PAGES) {
    const sf = parse(file);
    walk(sf, (n) => {
      if (isPair(n)) return false;
      if (ts.isImportDeclaration(n) || ts.isTypeNode(n)) return false;
      if (ts.isJsxText(n)) {
        const text = n.text.trim().replace(/\s+/g, " ");
        if (!SAME.test(text)) bad.push(`${where(sf, n)} ${text}`);
      } else if (isText(n)) {
        const text = words(n);
        const holder = ts.isJsxExpression(n.parent) ? n.parent.parent : n.parent;
        const shown = (ts.isJsxAttribute(holder) || ts.isPropertyAssignment(holder)) && SHOWN.has(holder.name.getText().replace(/"/g, ""));
        const child = ts.isJsxExpression(n.parent) && !ts.isJsxAttribute(holder);
        if (SAME.test(text)) return;
        // What is translated on its way to the screen has to be in the server's list.
        if (CANONICAL.includes(file) && translated(n)) return;
        if (shown || child || (portuguese(text) && !/^([a-z][\w./:-]*|[A-Z][A-Z0-9_]*_[A-Z0-9_]*)$/.test(text) && !classes(n))) bad.push(`${where(sf, n)} ${text}`);
      }
    });
  }
  assert.deepEqual(bad, []);
});
const classes = (n) => {
  for (let p = n.parent; p; p = p.parent) if (ts.isJsxAttribute(p)) return /className|style|^d$|href|sizes/.test(p.name.getText());
  return false;
};

test("both texts are complete, with the same parts that change", () => {
  const bad = [];
  let count = 0;
  /** Names and words that are the same in English. */
  const alike = /^(E-mail|GPS|VIN|PT|pt|Europe\/Lisbon|Airbags \(SRS\)|Normal|Online|BYD push|24 h|Euro \(€\)|Real \(R\$\)|MQTT: \{error\}|)$/;
  const values = (n) => (ts.isTemplateExpression(n) ? n.templateSpans.map((s) => s.expression.getText().replace(/"[^"]*"/g, '""').replace(/\.label\.(en|pt)$/, "")).sort() : []);
  for (const file of [...PAGES, ...files("src/lib", /\.ts$/), ...files("src/app", /\.ts$/)]) {
    const sf = parse(file);
    walk(sf, (n) => {
      if (!isPair(n)) return;
      const [en, pt] = n.arguments;
      if (!isText(en) || !isText(pt)) return;
      count++;
      const at = where(sf, n);
      if (!words(en).trim() || !words(pt).trim()) bad.push(`${at} vazio`);
      if (inner(en) === inner(pt) && !alike.test(inner(en))) bad.push(`${at} igual nas duas línguas: ${inner(en)}`);
      if (/[ãõçáéíóúâêôà]/i.test(words(en))) bad.push(`${at} português no inglês: ${inner(en)}`);
      if (/\b(the|and|with|your|from|this)\b/i.test(words(pt).replace(/Management API|the/g, "x"))) bad.push(`${at} inglês no português: ${inner(pt)}`);
      const holes = (x) => (inner(x).match(/\{\w+,?\}/g) ?? []).sort();
      if (/server-text/.test(file) && JSON.stringify(holes(en)) !== JSON.stringify(holes(pt))) bad.push(`${at} partes diferentes: ${inner(en)}`);
      // A word in the singular or plural may need a value more in one of them.
      const [a, b] = [new Set(values(en)), new Set(values(pt))];
      for (const v of [...a].filter((x) => !b.has(x)).concat([...b].filter((x) => !a.has(x)))) if (!/=== 1 \?/.test(v)) bad.push(`${at} partes diferentes: ${v}`);
    });
  }
  assert.deepEqual(bad, []);
  assert.ok(count > 500, `só ${count} textos encontrados`);
});

/** Whether a text of a page is one of the server's, so say() translates it. */
function translated(n) {
  // BYD's error codes have their explanation in brackets, after what BYD said.
  return [sample(n), `Xpto7 (${sample(n)})`].some((text) => serverText("en", text) !== text);
}
/** The text with something in each part that changes. */
const sample = (n) => (ts.isTemplateExpression(n) ? n.head.text + n.templateSpans.map((s) => `Xpto7${s.literal.text}`).join("") : n.text);

/** Only for the terminal, the browser's console or the server's owner, never sent to a page. */
const INTERNAL = /^(\[byd-pulse\]|Dados de vários utilizadores)/;
const inLog = (n) => {
  for (let p = n.parent; p; p = p.parent) {
    if (ts.isCallExpression(p) && /^(console\.|log$|warn$)/.test(p.expression.getText())) return true;
    if (ts.isFunctionLike(p)) return false;
  }
  return false;
};

test("every text the server writes has its English one", () => {
  const bad = [];
  for (const file of [...files("src/lib", /\.ts$/), ...files("src/app/api", /\.ts$/), "src/proxy.ts"]) {
    // Titles that go to Google Analytics never change with the language (docs/analytics.md).
    if (/src\/lib\/(i18n|analytics)\//.test(file)) continue;
    const sf = parse(file);
    walk(sf, (n) => {
      if (isPair(n) || ts.isImportDeclaration(n) || ts.isTypeNode(n)) return false;
      if (!isText(n) || !portuguese(words(n)) || !/\s/.test(words(n).trim())) return;
      if (inLog(n) || INTERNAL.test(words(n)) || translated(n) || SAME.test(words(n))) return;
      bad.push(`${where(sf, n)} ${n.getText().slice(0, 160)}`);
    });
  }
  assert.deepEqual(bad, []);
});

test("texts of the server are translated when shown, also stored ones with changing parts", () => {
  const en = (text) => serverText("en", text);
  assert.equal(en("Definições alteradas: Fuso horário, Modo Viagem"), "Settings changed: Time zone, Travel Mode");
  assert.equal(en("Leitura completa do carro (com falhas: realtime, gps)"), "Full reading of the car (with failures: realtime, gps)");
  assert.equal(en('"Capacidade útil da bateria" tem de ser um número'), '"Usable battery capacity" must be a number');
  assert.equal(
    en("Falha na consulta ao carro: Falha no login BYD: code=1033 Network busy | A BYD está a limitar os logins desta conta. Espera alguns minutos."),
    "Checking the car failed: BYD login failed: code=1033 Network busy | BYD is limiting this account's logins. Wait a few minutes.",
  );
  assert.equal(en("A BYD não aceitou este login: Rede ocupada"), "BYD didn't accept this login: Network busy");
  // BYD's own words, and everything in Portuguese, stay as they came.
  assert.equal(en("車輛離線"), "車輛離線");
  assert.equal(serverText("pt", "Erro 500"), "Erro 500");
  assert.equal(en(problem(new TypeError("Failed to fetch"))), "The dashboard couldn't be reached. Check your internet connection.");
  assert.equal(en(problem(new DOMException("x", "TimeoutError"))), "The dashboard took too long to answer. Try again.");
});

test("numbers, dates and money follow the language", () => {
  const [en, pt] = [i18n("en"), i18n("pt")];
  assert.equal(en, i18n("en"));
  assert.deepEqual([en.fmt(1234.5, "km"), pt.fmt(12.5, "km"), en.fmt(null)], ["1,234.5 km", "12,5 km", "—"]);
  assert.deepEqual([en.money(1.5, "EUR"), pt.money(1.5, "EUR").replace(/\s/g, " ")], ["€1.50", "1,50 €"]);
  const at = new Date(2026, 11, 24, 18, 5).getTime();
  assert.deepEqual([en.time(at), pt.time(at), en.date(at), pt.date(at)], ["18:05", "18:05", "24/12/2026", "24/12/2026"]);
  assert.deepEqual([en.timeAgo(Date.now() - 180_000), pt.timeAgo(Date.now() - 180_000)], ["3 min ago", "há 3 min"]);
  assert.deepEqual([cleanNumber("0,185", 3, "."), cleanNumber(".5", 2, "."), cleanNumber("0.18", 2, ",")], ["0.185", "0.5", "0,18"]);
});

let app, byd;
before(async () => {
  const dir = workspace();
  byd = await fakeByd({ "ana@example.com": { password: "pw-ana", cars: { VINANA00000000001: { soc: 50, lat: 38.7 } } } }, dir);
  app = await startApp(dir, byd);
});
after(async () => {
  await app?.stop();
  byd?.close();
});
const page = async (route, cookie = "") => {
  const r = await fetch(app.url + route, { redirect: "manual", headers: cookie ? { cookie } : {} });
  return { status: r.status, html: await r.text() };
};

test("English until a language is chosen, and the page already comes in the chosen one", async () => {
  const first = (await page("/login")).html;
  assert.match(first, /<html lang="en-GB"/);
  assert.match(first, /Sign in to BYD Pulse/);
  assert.match(first, /<title>Sign in · BYD Pulse<\/title>/);
  assert.match(first, /manifest\.webmanifest\?lang=en/);
  const pt = (await page("/login", "byd_lang=pt")).html;
  assert.match(pt, /<html lang="pt-PT"/);
  assert.match(pt, /Entrar no BYD Pulse/);
  assert.equal(pt.match(/<title>/g).length, 1);
  assert.match((await page("/")).html, /It(&#x27;|')s free/);
  assert.match((await page("/", "byd_lang=pt")).html, /É grátis/);
  assert.match((await page("/login", "byd_lang=xx")).html, /<html lang="en-GB"/);
  assert.equal(JSON.parse((await page("/manifest.webmanifest?lang=pt")).html).lang, "pt-PT");
  assert.equal(JSON.parse((await page("/manifest.webmanifest")).html).lang, "en-GB");
});

test("the choice is kept in the browser, without signing in, and signing out keeps it", async () => {
  const choose = (lang, headers = {}) => fetch(`${app.url}/api/language`, { method: "POST", headers: { origin: app.url, "content-type": "application/json", ...headers }, body: JSON.stringify({ lang }) });
  const saved = await choose("pt");
  assert.equal(saved.status, 200);
  assert.match(saved.headers.get("set-cookie"), /byd_lang=pt; Path=\/; .*Max-Age=34560000/i);
  assert.equal((await choose("fr")).status, 400);
  assert.equal((await choose("en", { origin: "https://example.com" })).status, 403);

  const { cookie } = await app.login("ana@example.com", "pw-ana");
  for (const [route, en, pt] of [["/history", "History", "Histórico"], ["/events", "Events", "Eventos"], ["/settings", "Settings", "Definições"], ["/admin", "Administration", "Administração"], ["/nothing-here", "Page not found", "Página não encontrada"]]) {
    assert.match((await page(route, `byd_session=${cookie}`)).html, new RegExp(`<title>${en} · BYD Pulse</title>`), route);
    assert.match((await page(route, `byd_session=${cookie}; byd_lang=pt`)).html, new RegExp(`<title>${pt} · BYD Pulse</title>`), route);
  }
  const out = await fetch(`${app.url}/api/auth/logout`, { method: "POST", headers: { origin: app.url, "content-type": "application/json", cookie: `byd_session=${cookie}; byd_lang=pt` }, body: "{}" });
  assert.equal(out.status, 200);
  assert.doesNotMatch(out.headers.get("set-cookie") ?? "", /byd_lang/);
});
