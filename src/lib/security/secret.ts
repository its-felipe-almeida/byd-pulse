import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { PRIVATE_DIR } from "./files";
import { pair } from "@/lib/i18n/lang";
import { Failure } from "@/lib/i18n/message";

/**
 * Encrypts what gives access to a BYD account (password and session) before it
 * is written to data/. The key stays outside the project folder, so a copy of
 * the folder (zip, backup, cloud sync, repository) does not reveal them. It
 * does not protect from somebody who can already read this computer user's
 * files: the server has to open the passwords by itself to sign in to BYD.
 */
function keyFile(): string {
  return process.env.BYD_KEY_FILE?.trim() || path.join(/*turbopackIgnore: true*/ os.homedir(), ".byd-pulse", "secret.key");
}

/** The key itself, where there is no disk to keep it on (Vercel). */
const envKey = () => process.env.BYD_SECRET_KEY?.trim();

const g = globalThis as unknown as { bydSecretKey?: { file: string; key: Buffer } };

function key(create: boolean): Buffer | null {
  const given = envKey();
  if (given) {
    const k = Buffer.from(given, "hex");
    if (k.length !== 32) throw new Failure(pair("BYD_SECRET_KEY must have 64 hexadecimal digits", "BYD_SECRET_KEY tem de ter 64 dígitos hexadecimais"));
    return k;
  }
  const file = keyFile();
  if (g.bydSecretKey?.file === file) return g.bydSecretKey.key;
  if (!existsSync(/*turbopackIgnore: true*/ file)) {
    if (!create) return null;
    mkdirSync(/*turbopackIgnore: true*/ path.dirname(file), PRIVATE_DIR);
    // "wx": never replace a key that appeared meanwhile.
    writeFileSync(/*turbopackIgnore: true*/ file, randomBytes(32).toString("hex"), { mode: 0o600, flag: "wx" });
  }
  const k = Buffer.from(readFileSync(/*turbopackIgnore: true*/ file, "utf8").trim(), "hex");
  if (k.length !== 32) throw new Failure(pair(`The key in ${file} is damaged`, `A chave em ${file} está danificada`));
  g.bydSecretKey = { file, key: k };
  return k;
}

/** Encrypt. `owner` ties the result to one user and purpose: moved elsewhere, it does not open. */
export function seal(text: string, owner: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(true)!, iv).setAAD(Buffer.from(owner));
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url");
}

/** Decrypt, or null when the key is missing or is not the one that encrypted it. */
export function unseal(sealed: string, owner: string): string | null {
  try {
    const k = key(false);
    if (!k) return null;
    const raw = Buffer.from(sealed, "base64url");
    const d = createDecipheriv("aes-256-gcm", k, raw.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(owner));
    d.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
