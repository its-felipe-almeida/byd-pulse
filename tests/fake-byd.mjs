/**
 * A pretend BYD cloud for the tests: the same encryption and answers as the
 * real one, for made-up accounts, plus its MQTT broker. Listens on 127.0.0.1 only.
 */
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import tls from "node:tls";
import { decodeEnvelope, encodeEnvelope } from "../src/lib/byd/bangcle.ts";
import { aesDecryptUtf8, aesEncryptHex, md5Hex, pwdLoginKey } from "../src/lib/byd/crypto.ts";

const require = createRequire(import.meta.url);
const mqttPacket = createRequire(require.resolve("mqtt"))("mqtt-packet");

/** accounts: { "a@x.pt": { password, cars: { VIN: { soc, lat, realtime?, charging? } } } } */
export async function fakeByd(accounts, dir) {
  const byId = new Map();
  const log = { logins: [], requests: [], foreign: [], refuse: null, rotate: false, mqtt: { open: 0, max: 0, total: 0 } };
  for (const [email, a] of Object.entries(accounts)) {
    a.userId = `id-${md5Hex(email).slice(0, 8)}`;
    a.tokens = { userId: a.userId, encryToken: randomBytes(8).toString("hex"), signToken: randomBytes(8).toString("hex") };
    byId.set(a.userId, { email, ...a });
  }

  const realtime = (car) => ({
    onlineState: 1, elecPercent: car.soc, enduranceMileage: car.soc * 4, totalMileage: 1000 + car.soc, speed: 0, chargingState: 0,
    leftFrontTirepressure: 2.5, time: Math.floor(Date.now() / 1000), marker: car.marker, ...car.realtime,
  });

  function answer(endpoint, outer) {
    if (endpoint === "/app/account/login") {
      log.logins.push(outer.identifier);
      if (log.refuse?.(outer.identifier)) return { code: "1033", message: "Network busy" };
      const a = accounts[outer.identifier.toLowerCase()];
      if (!a || outer.signKey !== a.password) return { code: "3008", message: "wrong" };
      // A new login ends the previous session, as the real BYD can do.
      if (log.rotate) Object.assign(a.tokens, { encryToken: randomBytes(8).toString("hex"), signToken: randomBytes(8).toString("hex") });
      return { code: "0", respondData: aesEncryptHex(JSON.stringify({ token: a.tokens }), pwdLoginKey(a.password)) };
    }
    const a = byId.get(outer.identifier);
    if (!a) return { code: "1002", message: "no session" };
    const key = md5Hex(a.tokens.encryToken);
    let inner;
    try {
      inner = JSON.parse(aesDecryptUtf8(outer.encryData, key));
    } catch {
      return { code: "1002", message: "session ended" };
    }
    log.requests.push({ email: a.email, endpoint, vin: inner.vin });
    const ok = (data) => ({ code: "0", respondData: aesEncryptHex(JSON.stringify(data), key) });
    if (endpoint.endsWith("getAllListByUserId")) return ok(Object.keys(a.cars).map((vin) => ({ vin, outModelType: "BYD DOLPHIN", energyType: "0", autoAlias: `carro de ${a.email}` })));
    if (endpoint.endsWith("getEmqBrokerIp")) return ok({ emqBroker: `localhost:${broker.address().port}` });
    if (endpoint.endsWith("getUnReadMessageList")) return ok([]);
    const car = a.cars[inner.vin];
    if (!car) {
      log.foreign.push({ email: a.email, endpoint, vin: inner.vin });
      return { code: "8002", message: "not yours" };
    }
    if (endpoint.includes("RealTime")) return ok(realtime(car));
    if (endpoint.includes("Gps") && car.noGps) return { code: "6051", message: "no gps" };
    if (endpoint.includes("Gps") && car.gpsByPush) {
      // What the real one often does: nothing useful over HTTP, the position by MQTT.
      if (endpoint.endsWith("getGpsInfo")) setTimeout(() => send(a.email, { event: "remoteControl", vin: inner.vin, data: { respondData: { res: 2, data: { latitude: car.lat, longitude: -9.1, gpsTimeStamp: Math.floor(Date.now() / 1000) } } } }), 300);
      return { code: "6051", message: "no gps" };
    }
    if (endpoint.includes("Gps")) return ok({ latitude: car.lat, longitude: -9.1, gpsTimeStamp: Math.floor(Date.now() / 1000) });
    if (endpoint.includes("smartCharge")) return ok({ soc: car.soc, chargingState: 0, ...car.charging });
    return ok({});
  }

  const api = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const outer = JSON.parse(decodeEnvelope(JSON.parse(body).request).replace(/^F(?=[{[])/, ""));
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ response: encodeEnvelope(JSON.stringify(answer(req.url, outer))) }));
    });
  });

  // MQTT over TLS with a throwaway certificate; the dashboard trusts it through NODE_EXTRA_CA_CERTS.
  const cert = path.join(dir, "broker.crt");
  const keyFile = path.join(dir, "broker.key");
  execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "2", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost", "-keyout", keyFile, "-out", cert], { stdio: "ignore" });
  const subscribers = new Map();
  const send = (email, msg) => {
    const a = accounts[email];
    subscribers.get(a.userId)?.({ cmd: "publish", topic: `oversea/res/${a.userId}`, qos: 0, retain: false, dup: false, payload: aesEncryptHex(JSON.stringify(msg), md5Hex(a.tokens.encryToken)) });
  };
  const broker = tls.createServer({ cert: readFileSync(cert), key: readFileSync(keyFile) }, (socket) => {
    const parser = mqttPacket.parser({ protocolVersion: 5 });
    const send = (p) => socket.write(mqttPacket.generate(p, { protocolVersion: 5 }));
    let user;
    parser.on("packet", (p) => {
      if (p.cmd === "connect") {
        user = p.username;
        log.mqtt.total++;
        log.mqtt.max = Math.max(log.mqtt.max, ++log.mqtt.open);
        send({ cmd: "connack", reasonCode: 0, sessionPresent: false });
      } else if (p.cmd === "subscribe") {
        for (const s of p.subscriptions) if (s.topic === `oversea/res/${user}`) subscribers.set(user, send);
        send({ cmd: "suback", messageId: p.messageId, granted: [0] });
      } else if (p.cmd === "pingreq") send({ cmd: "pingresp" });
    });
    socket.on("data", (d) => parser.parse(d));
    socket.on("error", () => {});
    socket.on("close", () => {
      if (!user) return;
      log.mqtt.open--;
      subscribers.delete(user);
    });
  });

  await Promise.all([new Promise((r) => api.listen(0, "127.0.0.1", r)), new Promise((r) => broker.listen(0, "localhost", r))]);
  return {
    url: `http://127.0.0.1:${api.address().port}`,
    ca: cert,
    log,
    connected: (email) => subscribers.has(accounts[email].userId),
    /** What BYD sends by itself when something about a car changes. */
    push(email, vin, fields) {
      const a = accounts[email];
      const msg = { event: "vehicleInfo", vin, data: { respondData: { time: Math.floor(Date.now() / 1000) + 1, ...fields } } };
      subscribers.get(a.userId)({ cmd: "publish", topic: `oversea/res/${a.userId}`, qos: 0, retain: false, dup: false, payload: aesEncryptHex(JSON.stringify(msg), md5Hex(a.tokens.encryToken)) });
    },
    send,
    session: (email) => ({ userId: accounts[email].userId, contentKey: md5Hex(accounts[email].tokens.encryToken), signKey: md5Hex(accounts[email].tokens.signToken), signToken: accounts[email].tokens.signToken, createdAt: Date.now() }),
    close() {
      api.close();
      broker.close();
    },
  };
}
