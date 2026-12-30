/**
 * Runs the dashboard so that other devices reach it only over HTTPS:
 *  - Next.js listens on this computer only (http://localhost:3000);
 *  - phones use https://<name>.local:3443, served here with the certificate
 *    from certs.mjs and passed on to Next.js.
 *
 *   npm run secure          production (builds first)
 *   npm run secure:dev      development, reloads when files change
 *
 * PORT and HTTPS_PORT change the ports. The messages are in Portuguese when the Terminal is, and in English otherwise.
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureCertificates } from "./certs.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DEV = process.argv.includes("--dev");
const NEXT_PORT = Number(process.env.PORT) || 3000;
const TLS_PORT = Number(process.env.HTTPS_PORT) || 3443;
const NEXT_BIN = path.join(ROOT, "node_modules", "next", "dist", "bin", "next");

const PT = Intl.DateTimeFormat().resolvedOptions().locale.startsWith("pt");
const t = (en, pt) => (PT ? pt : en);

/** The name other devices on the network find this computer by (Bonjour). */
function localName() {
  if (process.platform === "darwin") {
    try {
      const n = execFileSync("/usr/sbin/scutil", ["--get", "LocalHostName"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
      if (/^[A-Za-z0-9-]+$/.test(n)) return `${n.toLowerCase()}.local`;
    } catch {
      // Use the host name below.
    }
  }
  const n = os.hostname().split(".")[0].toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/^-+|-+$/g, "");
  return `${n || "byd-pulse"}.local`;
}

/** This computer's addresses on private networks. */
function lanAddresses() {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((a) => a && a.family === "IPv4" && !a.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address))
    .map((a) => a.address)
    .sort();
}

const HOST = localName();
const certificates = () => ensureCertificates(path.join(ROOT, "data", "https"), [HOST, "localhost"], ["127.0.0.1", ...lanAddresses()]);

function portFree(port, host) {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once("error", () => resolve(false));
    s.listen({ port, host, exclusive: true }, () => s.close(() => resolve(true)));
  });
}

// ------------------------------------------------------------ HTTPS to Next.js

/** Headers that belong to one connection, plus the ones only this server may set. */
const DROP = new Set(["connection", "keep-alive", "proxy-connection", "transfer-encoding", "te", "trailer", "upgrade", "forwarded"]);

function forwardedHeaders(req) {
  const out = {};
  for (const [k, v] of Object.entries(req.headers)) if (!DROP.has(k) && !k.startsWith("x-forwarded-") && !k.startsWith("x-middleware-")) out[k] = v;
  out["x-forwarded-for"] = (req.socket.remoteAddress ?? "").replace(/^::ffff:/, "");
  out["x-forwarded-proto"] = "https";
  out["x-forwarded-host"] = req.headers.host ?? "";
  out["x-forwarded-port"] = String(TLS_PORT);
  // Next.js only serves its development files to pages opened as localhost.
  if (DEV && req.url.startsWith("/_next/")) {
    if (out.origin) out.origin = `http://localhost:${NEXT_PORT}`;
    if (out.referer) out.referer = `http://localhost:${NEXT_PORT}/`;
  }
  return out;
}

/** Next.js development tools (source code, opening files in the editor) stay on this computer. */
const isDevTool = (url) => /^\/+(__nextjs|_next\/mcp)/i.test(url.replace(/%5f/gi, "_"));

function handle(req, res) {
  if (isDevTool(req.url)) {
    res.writeHead(404).end();
    return;
  }
  const headers = forwardedHeaders(req);
  // A body of unknown size keeps being sent in chunks.
  if (req.headers["transfer-encoding"]) headers["transfer-encoding"] = "chunked";
  const up = http.request({ host: "127.0.0.1", port: NEXT_PORT, method: req.method, path: req.url, headers }, (r) => {
    const h = { ...r.headers };
    for (const k of ["connection", "keep-alive", "transfer-encoding"]) delete h[k];
    res.writeHead(r.statusCode, h);
    res.flushHeaders();
    r.pipe(res);
    r.on("error", () => res.destroy());
  });
  up.on("error", () => {
    if (res.headersSent) res.destroy();
    else res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" }).end(t("The dashboard is starting or has stopped. Try again in a moment.", "O painel está a arrancar ou parou. Tenta de novo daqui a pouco."));
  });
  // The page was closed: let go of its live stream too.
  res.on("close", () => up.destroy());
  req.pipe(up);
}

/** Development only: the connection that reloads the page when a file changes. */
function handleUpgrade(req, socket, head) {
  socket.on("error", () => socket.destroy());
  let own = false;
  try {
    own = new URL(req.headers.origin).host === req.headers.host;
  } catch {
    // No origin: not a page of this dashboard.
  }
  if (!DEV || !own || !req.url.startsWith("/_next/") || isDevTool(req.url)) {
    socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
    return;
  }
  const up = net.connect(NEXT_PORT, "127.0.0.1", () => {
    const headers = { ...forwardedHeaders(req), connection: "Upgrade", upgrade: "websocket" };
    up.write(`GET ${req.url} HTTP/1.1\r\n${Object.entries(headers).map(([k, v]) => `${k}: ${v}`).join("\r\n")}\r\n\r\n`);
    up.write(head);
    up.pipe(socket).pipe(up);
  });
  up.on("error", () => socket.destroy());
  socket.on("close", () => up.destroy());
  up.on("close", () => socket.destroy());
}

/** The old http:// address on the network only answers with the way to the secure one. */
function redirect(req, res) {
  let host = HOST;
  try {
    host = new URL(`http://${req.headers.host}`).hostname;
  } catch {
    // Use the computer's name.
  }
  res.writeHead(307, { Location: `https://${host}:${TLS_PORT}/`, "Cache-Control": "no-store", Connection: "close" }).end();
}

// ----------------------------------------------------------------------- start

if (!(await portFree(NEXT_PORT, "127.0.0.1")) || !(await portFree(NEXT_PORT, "0.0.0.0"))) {
  console.error(
    t(
      `\nPort ${NEXT_PORT} is in use: the dashboard is already running in another Terminal window.\nStop it first (Ctrl+C in that window) and run this command again.\n`,
      `\nA porta ${NEXT_PORT} está ocupada: o painel já está a correr noutra janela do Terminal.\nPára-o primeiro (Ctrl+C nessa janela) e volta a correr este comando.\n`,
    ),
  );
  process.exit(1);
}
if (!(await portFree(TLS_PORT, "0.0.0.0"))) {
  console.error(
    t(
      `\nPort ${TLS_PORT} is in use by another program. Choose another one, for example: HTTPS_PORT=3444 npm run secure\n`,
      `\nA porta ${TLS_PORT} está ocupada por outro programa. Escolhe outra, por exemplo: HTTPS_PORT=3444 npm run secure\n`,
    ),
  );
  process.exit(1);
}

let current = certificates();
const firstTime = current.createdAuthority;
if (!DEV) {
  const build = spawnSync(process.execPath, [NEXT_BIN, "build"], { cwd: ROOT, stdio: "inherit" });
  if (build.status !== 0) process.exit(build.status ?? 1);
}

const child = spawn(process.execPath, [NEXT_BIN, DEV ? "dev" : "start", "-H", "127.0.0.1", "-p", String(NEXT_PORT)], { cwd: ROOT, stdio: "inherit" });
let stopping = false;
const stop = (code) => {
  if (stopping) return;
  stopping = true;
  child.kill("SIGTERM");
  setTimeout(() => process.exit(code), 1500).unref();
};
child.on("exit", (code) => process.exit(code ?? 0));
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
process.on("SIGHUP", () => stop(0)); // the Terminal window was closed

const server = https.createServer({ cert: current.cert, key: current.key, minVersion: "TLSv1.2" }, handle);
server.on("upgrade", handleUpgrade);
server.on("tlsClientError", () => {}); // a device that does not trust the certificate yet
server.on("error", (err) => {
  console.error(`HTTPS: ${err.message}`);
  stop(1);
});
server.listen(TLS_PORT, "0.0.0.0");

/** One redirect per network address, because Next.js holds the same port on 127.0.0.1. */
const redirects = new Map();
function refreshNetwork() {
  const ips = lanAddresses();
  for (const [ip, s] of redirects) {
    if (ips.includes(ip)) continue;
    s.close();
    redirects.delete(ip);
  }
  for (const ip of ips) {
    if (redirects.has(ip)) continue;
    const s = http.createServer(redirect);
    s.on("error", () => redirects.delete(ip));
    s.listen(NEXT_PORT, ip);
    redirects.set(ip, s);
  }
  // A new address (another network) or a certificate near its end.
  const next = certificates();
  if (next.cert !== current.cert) server.setSecureContext({ cert: next.cert, key: next.key, minVersion: "TLSv1.2" });
  current = next;
}
refreshNetwork();
setInterval(() => {
  try {
    refreshNetwork();
  } catch (err) {
    console.error(`HTTPS: ${err.message}`);
  }
}, 60_000).unref();

console.log(`
  ${t("On this computer:        ", "Neste computador:        ")} http://localhost:${NEXT_PORT}
  ${t("On the phone (encrypted):", "No telemóvel (cifrado):  ")} https://${HOST}:${TLS_PORT}
${firstTime ? t("\n  First time: the phone has to trust this certificate, just once.\n", "\n  Primeira vez: o telemóvel tem de confiar neste certificado, uma só vez.\n") : ""}
  ${t("Certificate for the phone:", "Certificado para o telemóvel:")} ${path.relative(ROOT, current.caFile)}
  ${t("Steps in docs/https.md", "Passos em docs/https.md")}
`);
