/**
 * Certificates for opening the dashboard over HTTPS on the local network.
 * The first run creates a private certificate authority, which the phone has
 * to trust once, and a certificate for this computer signed by it.
 *
 * The authority can only vouch for local names and private addresses (name
 * constraints): even with a copy of its key, nobody could imitate a real site.
 */
import { createHash, createPublicKey, generateKeyPairSync, randomBytes, sign, X509Certificate } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const DAY = 86_400_000;
const CA_DAYS = 3650;
/** Apple refuses certificates of private authorities valid for more than 825 days. */
const LEAF_DAYS = 397;
const RENEW_BEFORE_DAYS = 30;

// ---------------------------------------------------------------- DER encoding

const tlv = (tag, ...parts) => {
  const body = Buffer.concat(parts.map((p) => Buffer.from(p)));
  if (body.length < 128) return Buffer.concat([Buffer.from([tag, body.length]), body]);
  const len = [];
  for (let n = body.length; n > 0; n >>= 8) len.unshift(n & 0xff);
  return Buffer.concat([Buffer.from([tag, 0x80 | len.length, ...len]), body]);
};
const seq = (...p) => tlv(0x30, ...p);
const octets = (b) => tlv(0x04, b);
const bits = (b, unused = 0) => tlv(0x03, [unused], b);
const TRUE = tlv(0x01, [0xff]);
const oid = (dotted) => {
  const [a, b, ...rest] = dotted.split(".").map(Number);
  const out = [a * 40 + b];
  for (const n of rest) {
    const part = [n & 0x7f];
    for (let v = n >> 7; v > 0; v >>= 7) part.unshift((v & 0x7f) | 0x80);
    out.push(...part);
  }
  return tlv(0x06, out);
};
const serial = () => {
  const b = randomBytes(16);
  b[0] = (b[0] & 0x3f) | 0x40; // positive, fixed length
  return tlv(0x02, b);
};
/** Dates until 2049 use two-digit years, later ones four. */
const time = (ms) => {
  const s = new Date(ms).toISOString().replace(/[-:T]/g, "").slice(0, 14) + "Z";
  return Number(s.slice(0, 4)) < 2050 ? tlv(0x17, Buffer.from(s.slice(2))) : tlv(0x18, Buffer.from(s));
};
const name = (cn) => seq(tlv(0x31, seq(oid("2.5.4.3"), tlv(0x0c, Buffer.from(cn, "utf8")))));
const ext = (id, value, critical = false) => seq(oid(id), ...(critical ? [TRUE] : []), octets(value));
const ipBytes = (ip) => Buffer.from(ip.split(".").map(Number));

const ECDSA_SHA256 = seq(oid("1.2.840.10045.4.3.2"));
const spkiOf = (publicKey) => publicKey.export({ type: "spki", format: "der" });
/** SHA-1 of the DER key is the usual key identifier; it is a label, not a protection. */
const keyId = (publicKey) => createHash("sha1").update(spkiOf(publicKey)).digest();

function certificate({ subject, issuer, publicKey, issuerKey, days, extensions }) {
  const now = Date.now();
  const tbs = seq(
    tlv(0xa0, tlv(0x02, [2])), // v3
    serial(),
    ECDSA_SHA256,
    issuer,
    seq(time(now - DAY), time(now + days * DAY)),
    subject,
    spkiOf(publicKey),
    tlv(0xa3, seq(...extensions)),
  );
  const der = seq(tbs, ECDSA_SHA256, bits(sign("sha256", tbs, issuerKey)));
  return `-----BEGIN CERTIFICATE-----\n${der.toString("base64").replace(/(.{64})(?=.)/g, "$1\n")}\n-----END CERTIFICATE-----\n`;
}

const newKey = () => generateKeyPairSync("ec", { namedCurve: "P-256" });
const pemKey = (key) => key.export({ type: "pkcs8", format: "pem" });

// --------------------------------------------------------------- certificates

/** Private networks (and this computer) the authority may vouch for. */
const PRIVATE_NETS = [
  ["10.0.0.0", "255.0.0.0"],
  ["172.16.0.0", "255.240.0.0"],
  ["192.168.0.0", "255.255.0.0"],
  ["127.0.0.0", "255.0.0.0"],
];

function createAuthority(label) {
  const { publicKey, privateKey } = newKey();
  const subject = name(label);
  const permitted = [
    ...["local", "localhost"].map((d) => seq(tlv(0x82, Buffer.from(d)))),
    ...PRIVATE_NETS.map(([net, mask]) => seq(tlv(0x87, ipBytes(net), ipBytes(mask)))),
  ];
  const cert = certificate({
    subject,
    issuer: subject,
    publicKey,
    issuerKey: privateKey,
    days: CA_DAYS,
    extensions: [
      ext("2.5.29.19", seq(TRUE, tlv(0x02, [0])), true), // authority, for final certificates only
      ext("2.5.29.15", bits([0x06], 1), true), // signs certificates and revocations
      ext("2.5.29.14", octets(keyId(publicKey))),
      ext("2.5.29.30", seq(tlv(0xa0, ...permitted)), true),
    ],
  });
  return { cert, key: pemKey(privateKey) };
}

function createLeaf(ca, label, hosts, ips) {
  const { publicKey, privateKey } = newKey();
  const cert = certificate({
    subject: name(hosts[0]),
    issuer: name(label),
    publicKey,
    issuerKey: ca.key,
    days: LEAF_DAYS,
    extensions: [
      ext("2.5.29.19", seq(), true),
      ext("2.5.29.15", bits([0x80], 7), true), // digital signature
      ext("2.5.29.37", seq(oid("1.3.6.1.5.5.7.3.1"))), // web server
      ext("2.5.29.17", seq(...hosts.map((h) => tlv(0x82, Buffer.from(h))), ...ips.map((ip) => tlv(0x87, ipBytes(ip))))),
      ext("2.5.29.14", octets(keyId(publicKey))),
      ext("2.5.29.35", seq(tlv(0x80, keyId(createPublicKey(ca.cert))))),
    ],
  });
  return { cert, key: pemKey(privateKey) };
}

const readPair = (certFile, keyFile) =>
  existsSync(certFile) && existsSync(keyFile) ? { cert: readFileSync(certFile, "utf8"), key: readFileSync(keyFile, "utf8") } : null;
const daysLeft = (x509) => (new Date(x509.validTo).getTime() - Date.now()) / DAY;

/**
 * The certificate to serve for these names and addresses. Reuses what is in
 * `dir`; makes a new one when an address changed or it is about to expire.
 */
export function ensureCertificates(dir, hosts, ips) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
  const file = (f) => path.join(dir, f);
  const save = (f, text) => {
    writeFileSync(file(f), text, { mode: 0o600 });
    chmodSync(file(f), 0o600);
  };

  const caFile = file("BYD-Pulse.crt");
  let ca = readPair(caFile, file("ca.key"));
  let createdAuthority = false;
  if (!ca || daysLeft(new X509Certificate(ca.cert)) < LEAF_DAYS) {
    ca = createAuthority(`BYD Pulse (${hosts[0]})`);
    save("ca.key", ca.key);
    save("BYD-Pulse.crt", ca.cert);
    createdAuthority = true;
  }
  const caCert = new X509Certificate(ca.cert);
  const label = caCert.subject.replace(/^CN=/, "");

  let leaf = readPair(file("server.crt"), file("server.key"));
  if (leaf) {
    const x = new X509Certificate(leaf.cert);
    const good =
      x.checkIssued(caCert) &&
      x.verify(caCert.publicKey) &&
      daysLeft(x) > RENEW_BEFORE_DAYS &&
      hosts.every((h) => x.checkHost(h)) &&
      ips.every((ip) => x.checkIP(ip));
    if (!good) leaf = null;
  }
  if (!leaf) {
    leaf = createLeaf(ca, label, hosts, ips);
    save("server.key", leaf.key);
    save("server.crt", leaf.cert);
  }
  return { caFile, createdAuthority, cert: leaf.cert, key: leaf.key };
}
