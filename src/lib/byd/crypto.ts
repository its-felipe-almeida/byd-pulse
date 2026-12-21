/**
 * Inner-layer crypto and signing used by the BYD overseas API.
 * Ported from pyBYD (MIT): AES-128-CBC with a zero IV, hex-encoded,
 * plus the MD5/SHA1 based signature and checkcode.
 */
import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const ZERO_IV = Buffer.alloc(16);

function aesAlgorithm(key: Buffer): string {
  return `aes-${key.length * 8}-cbc`;
}

/** AES-CBC (zero IV, PKCS#7) encrypt, returning upper-case hex. Key is hex. */
export function aesEncryptHex(plaintext: string, keyHex: string): string {
  const key = Buffer.from(keyHex, "hex");
  const cipher = createCipheriv(aesAlgorithm(key), key, ZERO_IV);
  return Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]).toString("hex").toUpperCase();
}

/** AES-CBC (zero IV, PKCS#7) decrypt of a hex string. Key is hex. */
export function aesDecryptUtf8(cipherHex: string, keyHex: string): string {
  const key = Buffer.from(keyHex, "hex");
  const decipher = createDecipheriv(aesAlgorithm(key), key, ZERO_IV);
  return Buffer.concat([decipher.update(Buffer.from(cipherHex, "hex")), decipher.final()]).toString("utf8");
}

export function md5Hex(value: string): string {
  return createHash("md5").update(value, "utf8").digest("hex").toUpperCase();
}

/** Login AES key: MD5(MD5(password)). */
export function pwdLoginKey(password: string): string {
  return md5Hex(md5Hex(password));
}

/** SHA1 with alternating-case hex and every even-position "0" dropped. */
export function sha1Mixed(value: string): string {
  const digest = createHash("sha1").update(value, "utf8").digest();
  let mixed = "";
  digest.forEach((b, i) => {
    const h = b.toString(16).padStart(2, "0");
    mixed += i % 2 === 0 ? h.toUpperCase() : h.toLowerCase();
  });
  let out = "";
  for (let j = 0; j < mixed.length; j++) {
    if (mixed[j] === "0" && j % 2 === 0) continue;
    out += mixed[j];
  }
  return out;
}

/** MD5 of compact JSON with the four 8-char chunks reordered. */
export function computeCheckcode(payload: Record<string, unknown>): string {
  const md5 = createHash("md5").update(JSON.stringify(payload), "utf8").digest("hex");
  return md5.slice(24, 32) + md5.slice(8, 16) + md5.slice(16, 24) + md5.slice(0, 8);
}

/** `k1=v1&k2=v2...&password=<key>` with keys sorted. */
export function buildSignString(fields: Record<string, unknown>, password: string): string {
  const keys = Object.keys(fields).sort();
  const joined = keys.map((k) => `${k}=${fields[k] == null ? "null" : String(fields[k])}`).join("&");
  return `${joined}&password=${password}`;
}

/**
 * Compact JSON with non-ASCII escaped as \uXXXX, matching Python's
 * `json.dumps(..., separators=(",", ":"))` which the server-side signatures
 * were reverse engineered against.
 */
export function asciiJson(value: unknown): string {
  return JSON.stringify(value).replace(/[\u0080-\uffff]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
}

export function randomHex16(): string {
  return randomBytes(16).toString("hex").toUpperCase();
}
