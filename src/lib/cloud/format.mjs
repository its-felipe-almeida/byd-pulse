// @ts-check
/**
 * How the dashboard's data looks in Supabase, shared by the server (mirror.ts)
 * and the script that sends it there (scripts/nuvem.mjs). File names and
 * content are encrypted here, before they leave: Supabase only sees codes,
 * times and sizes.
 */
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";

/** The same as Failure in i18n/message.ts, which a script run by an older Node.js can't load. @param {string} en @param {string} pt */
const failure = (en, pt) => Object.assign(new Error(en), { text: { en, pt } });

/** @param {string} hex BYD_SECRET_KEY: 64 hexadecimal digits. */
export function keys(hex) {
  const secret = Buffer.from(hex.trim(), "hex");
  if (secret.length !== 32) throw failure("BYD_SECRET_KEY must have 64 hexadecimal digits", "BYD_SECRET_KEY tem de ter 64 dígitos hexadecimais");
  const sub = (/** @type {string} */ name) => createHmac("sha256", secret).update(`byd-pulse/cloud/${name}`).digest();
  return { index: sub("index"), content: sub("content"), cookies: sub("cookies") };
}

/** @typedef {ReturnType<typeof keys>} Keys */

/** The code a file is stored under. @param {Keys} k @param {string} path */
export const rowKey = (k, path) => createHmac("sha256", k.index).update(path).digest("hex").slice(0, 40);

/** Compress and encrypt. `where` ties it to its row: moved to another one, it does not open. @param {Keys} k @param {string} text @param {string} where */
export function pack(k, text, where) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", k.content, iv).setAAD(Buffer.from(where));
  const body = Buffer.concat([c.update(gzipSync(text)), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}

/** @param {Keys} k @param {string} packed @param {string} where */
export function unpack(k, packed, where) {
  const raw = Buffer.from(packed, "base64");
  const d = createDecipheriv("aes-256-gcm", k.content, raw.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(where));
  d.setAuthTag(raw.subarray(12, 28));
  return gunzipSync(Buffer.concat([d.update(raw.subarray(28)), d.final()])).toString("utf8");
}

/** Whose data a file is: the person's id, or "-" for the dashboard's own files. @param {string} path */
export const ownerOf = (path) => /^users\/([a-f0-9]{16})\//.exec(path)?.[1] ?? "-";

/** @param {Keys} k @param {string} path @param {string} content */
export function docRow(k, path, content) {
  const key = rowKey(k, path);
  return { key, owner: ownerOf(path), body: pack(k, JSON.stringify({ path, content }), key) };
}

/** What makes a line unique in its file: the car's time of a reading, or an event's id. @param {string} path @param {string} line */
export function lineId(path, line) {
  const v = JSON.parse(line);
  const id = path.endsWith("/events.jsonl") ? v.id : v.t;
  if (typeof id !== "number") throw failure("line without a time or a number", "linha sem hora nem número");
  return String(id);
}

/** @param {Keys} k @param {string} path @param {string} line @param {string} [id] */
export function lineRow(k, path, line, id = lineId(path, line)) {
  const key = rowKey(k, path);
  return { key, owner: ownerOf(path), kind: path.endsWith("/events.jsonl") ? "e" : "h", k: id, body: pack(k, line, `${key}:${id}`) };
}

/** Supabase's API. A new secret key goes only in `apikey`; an old service_role one (a JWT) goes in both. @param {string} url @param {string} secret */
export function supabase(url, secret) {
  const base = `${url.trim().replace(/\/+$/, "").replace(/\/rest\/v1$/, "")}/rest/v1`;
  const headers = { apikey: secret.trim(), "content-type": "application/json", ...(secret.trim().startsWith("eyJ") ? { authorization: `Bearer ${secret.trim()}` } : {}) };
  /** @param {string} path @param {RequestInit} [init] @returns {Promise<any>} */
  const call = async (path, init) => {
    const res = await fetch(`${base}/${path}`, { ...init, headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20_000) });
    const text = await res.text();
    if (!res.ok) {
      let detail = text.slice(0, 200);
      try {
        detail = JSON.parse(text).message ?? detail;
      } catch {}
      throw failure(`Supabase answered ${res.status}: ${detail}`, `Supabase respondeu ${res.status}: ${detail}`);
    }
    return text ? JSON.parse(text) : null;
  };
  return {
    get: call,
    /** @param {string} fn @param {object} args */
    rpc: (fn, args) => call(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args) }),
  };
}
