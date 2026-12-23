/** Runs the built dashboard on an empty data folder of its own, against the pretend BYD. */
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function workspace() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "byd-pulse-test-"));
  mkdirSync(path.join(dir, "data"));
  cpSync(path.join(ROOT, "data", "bangcle_tables.bin"), path.join(dir, "data", "bangcle_tables.bin"));
  return dir;
}

export async function until(fn, what, ms = 40_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) if (await fn()) return;
  throw new Error(`Não aconteceu a tempo: ${what}`);
}

const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => r(port)); }); });

// Values that Next.js would otherwise take from the project's own .env.local.
const NO_ENV = Object.fromEntries("BYD_USERNAME BYD_PASSWORD BYD_PASSWORD_BASE64 BYD_REGION BYD_COUNTRY_CODE BYD_LANGUAGE BYD_TIME_ZONE BYD_IDENTIFIER_TYPE BYD_POLL_MINUTES BYD_CACHE_SECONDS BYD_MQTT BYD_COLLECTOR BYD_BATTERY_KWH BYD_PRICE_KWH BYD_CURRENCY BYD_DEMO DASHBOARD_PASSWORD BYD_ALLOWED_HOSTS BYD_OWNER_EMAIL".split(" ").map((k) => [k, ""]));

export async function startApp(dir, byd, env = {}) {
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(ROOT, "node_modules/next/dist/bin/next"), "start", ROOT, "-H", "127.0.0.1", "-p", String(port)], {
    cwd: dir,
    env: { ...process.env, NODE_OPTIONS: "", ...NO_ENV, BYD_BASE_URL: byd.url, BYD_KEY_FILE: path.join(dir, "outside", "secret.key"), NODE_EXTRA_CA_CERTS: byd.ca, ...env },
  });
  let output = "";
  for (const s of [child.stdout, child.stderr]) s.on("data", (d) => (output += d));
  const url = `http://127.0.0.1:${port}`;
  await until(async () => (await fetch(`${url}/login`, { redirect: "manual" }).catch(() => null)) !== null, `arranque\n${output}`, 30_000);
  const request = async (route, { cookie, method = "GET", body, headers = {} } = {}) => {
    const res = await fetch(url + route, {
      method,
      redirect: "manual",
      headers: { ...(cookie ? { cookie: `byd_session=${cookie}` } : {}), ...(method === "GET" ? {} : { origin: url, "content-type": "application/json" }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    return { status: res.status, text, json, cookie: /byd_session=([^;]*)/.exec(res.headers.get("set-cookie") ?? "")?.[1] };
  };
  return {
    url,
    request,
    output: () => output,
    login: (username, password) => request("/api/auth/login", { method: "POST", body: { username, password, region: "eu", country: "PT", language: "pt", timeZone: "Europe/Lisbon", identifierType: "0" } }),
    /** Collects the live events of a page left open. */
    async listen(vin, cookie) {
      const ctl = new AbortController();
      const res = await fetch(`${url}/api/live/${vin}`, { headers: { cookie: `byd_session=${cookie}` }, signal: ctl.signal });
      const s = { status: res.status, text: "", closed: false, stop: () => ctl.abort() };
      (async () => { try { for await (const c of res.body) s.text += Buffer.from(c).toString(); } catch {} s.closed = true; })();
      return s;
    },
    async stop() {
      const gone = new Promise((r) => child.once("exit", r));
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 4000).unref();
      await gone;
    },
  };
}

/** Every file under a folder: { "relative/path": content }. */
export function tree(dir, base = dir, out = {}) {
  if (existsSync(dir)) for (const f of readdirSync(dir)) {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) tree(p, base, out);
    else if (f !== "bangcle_tables.bin") out[path.relative(base, p)] = readFileSync(p, "utf8");
  }
  return out;
}

export const write = (dir, file, data) => { mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); writeFileSync(path.join(dir, file), typeof data === "string" ? data : JSON.stringify(data)); };
export const users = (dir) => JSON.parse(readFileSync(path.join(dir, "data/users.json"), "utf8"));
