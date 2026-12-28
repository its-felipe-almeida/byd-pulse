/**
 * Takes the dashboard's data to Supabase, and brings it back.
 *
 *   npm run nuvem             envia os dados deste computador e prepara as variáveis da Vercel
 *   npm run nuvem -- vercel   copia as variáveis para colar na Vercel
 *   npm run nuvem -- cron     copia o cabeçalho para colar no cron-job.org
 *   npm run nuvem -- copia    guarda aqui uma cópia do que está na Supabase
 *   npm run nuvem -- voltar   volta a usar este computador, com os dados da Supabase
 *
 * Nothing secret is shown on screen. Data is encrypted before it leaves.
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { docRow, keys, lineId, lineRow, rowKey, supabase, unpack } from "../src/lib/cloud/format.mjs";

const ROOT = process.cwd();
const DATA = path.join(ROOT, "data");
const ENV = path.join(ROOT, ".env.vercel");
const MARKER = path.join(DATA, "moved-to-cloud.json");
const KEY_FILE = process.env.BYD_KEY_FILE?.trim() || path.join(os.homedir(), ".byd-pulse", "secret.key");
const DOCS = ["settings.json", "byd-session", "byd-login-block.json", "vehicles.json", "travel.json"];
const PRICES = /\.(trip|charge)-prices\.json$/;

const say = (...a) => console.log(...a);
class Stop extends Error {}
const read = (f) => readFileSync(f, "utf8");
const parseEnv = (f) => (existsSync(f) ? Object.fromEntries(read(f).split("\n").map((l) => /^\s*([A-Z0-9_]+)\s*=(.*)$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2].trim().replace(/^(["'])(.*)\1$/, "$2")])) : {});

function writeSecret(file, content) {
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(file, content, { mode: 0o600 });
  chmodSync(file, 0o600);
}

let lines;
/** `hidden`: what is typed or pasted does not show. */
async function ask(question, hidden = false) {
  if (!process.stdin.isTTY) {
    lines ??= read(0).split("\n");
    return (lines.shift() ?? "").trim();
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) {
    rl._writeToOutput = (s) => {
      if (s.includes(question)) process.stdout.write(question);
    };
  }
  const answer = await new Promise((r) => rl.question(question, r));
  rl.close();
  if (hidden) say();
  return answer.trim();
}

const listening = (port) =>
  new Promise((r) => {
    const s = net.connect(port, "127.0.0.1");
    s.once("connect", () => (s.destroy(), r(true)));
    s.once("error", () => r(false));
  });

async function mustBeStopped() {
  if (process.env.BYD_SKIP_PORT_CHECK) return;
  for (const port of [3000, 3443]) {
    if (await listening(port)) throw new Stop(`Há um programa a usar a porta ${port}, provavelmente o painel. Para-o com Ctrl+C na janela onde está a correr e tenta de novo.`);
  }
}

function toClipboard(text) {
  if (process.platform !== "darwin") return false;
  return spawnSync("pbcopy", { input: text }).status === 0;
}

async function connect() {
  const saved = parseEnv(ENV);
  const url = saved.SUPABASE_URL || (await ask("Endereço do projeto na Supabase (https://….supabase.co): "));
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url) && !/^http:\/\/127\.0\.0\.1:\d+$/.test(url)) throw new Stop("O endereço tem de ser como https://abcdefgh.supabase.co");
  const secret = saved.SUPABASE_SECRET_KEY || (await ask("Chave secreta da Supabase (sb_secret_…, não aparece ao colar): ", true));
  if (secret.startsWith("sb_publishable_")) throw new Stop("Essa é a chave pública. Preciso da secreta, que começa por sb_secret_.");
  if (!secret) throw new Stop("Falta a chave secreta.");
  const db = supabase(url, secret);
  try {
    await db.rpc("pulse_usage", { p_owner: "-" });
  } catch (err) {
    const m = err.text?.pt ?? err.message;
    if (/respondeu 40[13]/.test(m)) throw new Stop(`A Supabase não aceitou a chave. Confirma que copiaste a chave secreta deste projeto. (${m})`);
    if (/respondeu 404|schema cache/.test(m)) throw new Stop("Faltam as tabelas. Corre primeiro o supabase/esquema.sql no SQL Editor da Supabase.");
    throw new Stop(`Não consegui falar com a Supabase: ${m}`);
  }
  return { url: url.replace(/\/+$/, ""), secret, db };
}

function secretKey() {
  if (!existsSync(KEY_FILE)) throw new Stop(`Não encontro a chave que cifra a palavra-passe (${KEY_FILE}).`);
  return read(KEY_FILE).trim();
}

const fileLines = (f) => (existsSync(f) ? read(f).split("\n").filter((l) => l.trim()) : []);

/** Each line with a name of its own. Two readings can have the same time: both are kept. A line cut short by a crash, which the dashboard ignores too, stays here. */
function named(rel, raw) {
  const seen = new Map();
  const out = [];
  for (const line of raw) {
    let id;
    try {
      id = lineId(rel, line);
    } catch {
      continue;
    }
    const n = seen.get(id) ?? 0;
    seen.set(id, n + 1);
    out.push({ line, id: n ? `${id}.${n}` : id });
  }
  return out;
}

/** Settings of .env.local that the dashboard also needs on Vercel. The account itself goes encrypted with the data. */
const NOT_ON_VERCEL = new Set(["BYD_USERNAME", "BYD_PASSWORD", "BYD_PASSWORD_BASE64", "BYD_ALLOWED_HOSTS", "BYD_KEY_FILE", "BYD_BASE_URL", "BYD_SECRET_KEY", "BYD_OWNER_EMAIL"]);
const extraEnv = () => Object.entries(parseEnv(path.join(ROOT, ".env.local"))).filter(([k, v]) => v && (k.startsWith("BYD_") || k === "DASHBOARD_PASSWORD") && !NOT_ON_VERCEL.has(k));

async function send() {
  const registry = path.join(DATA, "users.json");
  if (!existsSync(registry)) throw new Stop("Não encontro data/users.json. Corre este comando na pasta do painel, depois de o teres usado neste computador.");
  if (existsSync(MARKER)) throw new Stop("Os dados deste computador já foram enviados. Para os trazer de volta: npm run nuvem -- voltar");
  await mustBeStopped();
  const people = JSON.parse(read(registry));
  const owner = people.users.find((u) => u.role === "owner");
  if (!owner) throw new Stop("Ainda ninguém entrou neste painel.");
  const hex = secretKey();
  const k = keys(hex);
  const settings = path.join(DATA, "users", owner.id, "settings.json");
  if (!existsSync(settings) || !JSON.parse(read(settings)).BYD_PASSWORD_SEALED) throw new Stop("A tua palavra-passe não está guardada no painel. Entra uma vez pela página de login e tenta de novo.");
  const { url, secret, db } = await connect();
  const there = await db.get(`pulse_docs?select=key&key=eq.${rowKey(k, "users.json")}&body=not.is.null`);
  if (there.length) throw new Stop("Esta Supabase já tem os dados de um painel. Não os substituí, porque podem ser mais recentes do que os deste computador.");

  const cron = parseEnv(ENV).CRON_SECRET || randomBytes(32).toString("hex");
  const env = [
    ["SUPABASE_URL", url],
    ["SUPABASE_SECRET_KEY", secret],
    ["BYD_SECRET_KEY", hex],
    ["BYD_OWNER_EMAIL", owner.email],
    ["CRON_SECRET", cron],
    ...extraEnv(),
  ];
  writeSecret(ENV, env.map(([a, b]) => `${a}=${/[\s#"'$]/.test(b) ? `'${b}'` : b}`).join("\n") + "\n");

  const docs = [];
  const files = [];
  const other = [];
  let torn = 0;
  for (const u of people.users) {
    const dir = path.join(DATA, "users", u.id);
    for (const f of existsSync(dir) ? readdirSync(dir) : []) if (f !== "history" && !DOCS.includes(f)) other.push(`users/${u.id}/${f}`);
    for (const f of DOCS) if (existsSync(path.join(dir, f))) docs.push([`users/${u.id}/${f}`, read(path.join(dir, f))]);
    const history = path.join(dir, "history");
    for (const f of existsSync(history) ? readdirSync(history) : []) {
      const rel = `users/${u.id}/history/${f}`;
      if (PRICES.test(f)) docs.push([rel, read(path.join(history, f))]);
      else if (f.endsWith(".jsonl")) {
        const raw = fileLines(path.join(history, f));
        files.push([rel, named(rel, raw)]);
        torn += raw.length - files.at(-1)[1].length;
      } else other.push(rel);
    }
  }
  const total = files.reduce((n, [, l]) => n + l.length, 0);
  let done = 0;
  for (const [rel, list] of files) {
    for (let i = 0; i < list.length; i += 200) {
      const part = list.slice(i, i + 200);
      await db.rpc("pulse_save", { p_docs: [], p_lines: part.map((l) => lineRow(k, rel, l.line, l.id)) });
      done += part.length;
      if (process.stdout.isTTY) process.stdout.write(`\rA enviar o histórico: ${done} de ${total} registos`);
    }
  }
  if (process.stdout.isTTY) say();
  await db.rpc("pulse_save", { p_docs: docs.map(([rel, content]) => docRow(k, rel, content)), p_lines: [] });

  // Read everything back and compare it with the files here, letter by letter.
  say("A conferir o que chegou…");
  const wrong = [];
  const arrived = new Map((await db.get("pulse_docs?select=key,body&body=not.is.null")).map((r) => [r.key, r.body]));
  for (const [rel, content] of docs) {
    const key = rowKey(k, rel);
    if (!arrived.has(key) || JSON.parse(unpack(k, arrived.get(key), key)).content !== content) wrong.push(rel);
  }
  for (const [rel, list] of files) if ((await downloadLines(db, k, rel)).join("\n") !== list.map((l) => l.line).join("\n")) wrong.push(rel);
  if (wrong.length) throw new Stop(`O que está na Supabase não é igual ao que está aqui em: ${wrong.join(", ")}. O painel deste computador continua a funcionar como antes.`);

  // The list of people goes last: until it is there, the dashboard on Vercel has no owner and nothing counts.
  const { legacy: _legacy, ...list } = people;
  void _legacy;
  await db.rpc("pulse_save", { p_docs: [docRow(k, "users.json", JSON.stringify(list, null, 2))], p_lines: [] });
  writeSecret(MARKER, JSON.stringify({ at: new Date().toISOString() }) + "\n");
  const sum = (events) => files.filter(([rel]) => rel.endsWith("/events.jsonl") === events).reduce((n, [, l]) => n + l.length, 0);
  const prices = docs.filter(([rel]) => PRICES.test(rel)).reduce((n, [, c]) => n + Object.keys(JSON.parse(c)).length, 0);
  say("\nEnviado, cifrado e conferido. O que está na Supabase é igual ao que está neste computador:");
  say(`  ${sum(false)} leituras do carro (é delas que saem as viagens e as cargas)`);
  say(`  ${sum(true)} eventos`);
  say(`  ${prices} preços do kWh dados a viagens e cargas`);
  say(`  ${docs.length + 1} ficheiros de definições, pessoas, carros e sessão da BYD`);
  if (torn) say(`  ${torn} linhas estragadas, que o painel já ignorava, ficaram só aqui.`);
  if (other.length) say(`  Não enviei estes ficheiros, que o painel não usa: ${other.join(", ")}`);
  say("O painel deste computador ficou parado, para só um falar com a BYD. Os ficheiros continuam em data/.");
  say("\nA seguir, para copiar as variáveis da Vercel:  npm run nuvem -- vercel");
}

function copy(text, what) {
  if (toClipboard(text)) say(`${what} Está na área de transferência: cola com Cmd+V. Não o envies a ninguém.`);
  else say(`${what} Abre o ficheiro .env.vercel nesta pasta para o copiar.`);
}

/** Everything in Supabase, opened: { "users/…/settings.json": content }. */
async function download(db, k) {
  const out = {};
  for (const r of await db.get("pulse_docs?select=key,body&body=not.is.null")) {
    const { path: rel, content } = JSON.parse(unpack(k, r.body, r.key));
    out[rel] = content;
  }
  if (!out["users.json"]) throw new Stop("Não há dados de nenhum painel nesta Supabase.");
  for (const u of JSON.parse(out["users.json"]).users) {
    const cars = out[`users/${u.id}/vehicles.json`] ? JSON.parse(out[`users/${u.id}/vehicles.json`]) : [];
    const local = path.join(DATA, "users", u.id, "history");
    const names = new Set(["events.jsonl", ...cars.map((v) => `${String(v.vin).replace(/[^A-Za-z0-9]/g, "")}.jsonl`), ...(existsSync(local) ? readdirSync(local).filter((f) => f.endsWith(".jsonl")) : [])]);
    for (const name of names) {
      const rel = `users/${u.id}/history/${name}`;
      const all = await downloadLines(db, k, rel);
      if (all.length) out[rel] = all.join("\n") + "\n";
    }
  }
  return out;
}

async function downloadLines(db, k, rel) {
  const key = rowKey(k, rel);
  const all = [];
  for (let last = 0; ; last = all.last) {
    const rows = await db.get(`pulse_lines?select=id,k,body&key=eq.${key}&id=gt.${last}&order=id.asc&limit=1000`);
    for (const r of rows) all.push(unpack(k, r.body, `${key}:${r.k}`));
    if (rows.length < 1000) return all;
    all.last = rows[rows.length - 1].id;
  }
}

const stamp = () => new Date().toISOString().replace(/[:.]/g, "-");
/** Only for the server on Vercel. */
const CLOUD_ONLY = /(^cron\.json|\/(overview-[A-Za-z0-9]+|collector|known)\.json)$/;

async function backup() {
  const { db } = await connect();
  const files = await download(db, keys(secretKey()));
  const dir = path.join(DATA, "backups", `nuvem-${stamp()}`);
  for (const [rel, content] of Object.entries(files)) writeSecret(path.join(dir, rel), content);
  say(`Cópia guardada em ${path.relative(ROOT, dir)}. A palavra-passe continua cifrada.`);
}

async function back() {
  if (!existsSync(MARKER)) throw new Stop("Este computador já está a usar os seus próprios dados.");
  say("Antes de continuar, desliga a tarefa no cron-job.org e deixa de usar o painel da Vercel. Se os dois falarem com a BYD, um termina a sessão do outro.");
  if (!/^s(im)?$/i.test(await ask("Já está desligada? (s/n) "))) throw new Stop("Não mudei nada.");
  const { db } = await connect();
  const files = await download(db, keys(secretKey()));
  const tmp = path.join(DATA, `.nuvem-${stamp()}`);
  for (const [rel, content] of Object.entries(files)) if (!CLOUD_ONLY.test(rel)) writeSecret(path.join(tmp, rel), content);
  const old = path.join(DATA, "backups", `antes-de-voltar-${stamp()}`);
  mkdirSync(old, { recursive: true, mode: 0o700 });
  // Keep what the old single-user files were matched with, or they would be added again.
  const legacy = JSON.parse(read(path.join(DATA, "users.json"))).legacy;
  if (legacy) writeSecret(path.join(tmp, "users.json"), JSON.stringify({ ...JSON.parse(files["users.json"]), legacy }, null, 2));
  renameSync(path.join(DATA, "users"), path.join(old, "users"));
  renameSync(path.join(DATA, "users.json"), path.join(old, "users.json"));
  renameSync(path.join(tmp, "users"), path.join(DATA, "users"));
  renameSync(path.join(tmp, "users.json"), path.join(DATA, "users.json"));
  rmSync(tmp, { recursive: true, force: true });
  rmSync(MARKER);
  say(`Feito. Os dados que estavam aqui ficaram em ${path.relative(ROOT, old)}. Podes arrancar o painel: npm run dev`);
}

const commands = {
  "": send,
  vercel: () => {
    if (!existsSync(ENV)) throw new Stop("Primeiro envia os dados: npm run nuvem");
    copy(read(ENV), "Variáveis para a Vercel.");
  },
  cron: () => {
    const secret = parseEnv(ENV).CRON_SECRET;
    if (!secret) throw new Stop("Primeiro envia os dados: npm run nuvem");
    copy(`Bearer ${secret}`, "Valor do cabeçalho Authorization.");
  },
  copia: backup,
  voltar: back,
};
try {
  const run = commands[process.argv[2] ?? ""];
  if (!run) throw new Stop("Comando desconhecido. Usa: npm run nuvem, ou npm run nuvem -- vercel | cron | copia | voltar");
  await run();
} catch (err) {
  console.error(`\n${err instanceof Stop ? err.message : err.text?.pt ?? `Erro inesperado: ${err.stack}`}`);
  process.exitCode = 1;
}
