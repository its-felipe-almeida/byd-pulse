import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { CLOUD, noteDropUser } from "@/lib/cloud/queue";
import { DATA_DIR, PRIVATE_DIR, writePrivate } from "@/lib/security/files";
import { MAX_USERS } from "./limits";
import { pair, type Pair } from "@/lib/i18n/lang";
import { Failure } from "@/lib/i18n/message";

/**
 * Who uses this dashboard. data/users.json lists the people: anybody with a BYD
 * account can join until MAX_USERS. Everything about one person lives in
 * data/users/<id>/.
 * Server code always receives a UserId explicitly, so nothing can fall back to
 * "the" account by accident. The type is branded: a VIN or an e-mail does not
 * compile in its place.
 */
export type UserId = string & { readonly __userId: true };

export interface User {
  id: UserId;
  /** E-mail of the BYD account, lower case. */
  email: string;
  role: "owner" | "member";
  /** Signs this person's cookies: a new one ends every session of theirs. */
  salt: string;
  createdAt: number;
  /** Only in the answer being made, never stored: the administrator asked to be treated as anybody else (asSeen in auth/session.ts). */
  viewing?: true;
}

export interface Registry {
  version: 1;
  users: User[];
  /** No longer used: e-mails authorised when only those could join. Kept because older versions refuse a list without it. */
  allowed: { email: string; addedAt: number }[];
  /** What was brought from the single-user version (see upgrade.ts). */
  legacy?: { backup: string | null; files: Record<string, string> };
}

export const REGISTRY_FILE = path.join(DATA_DIR, "users.json");
export const USERS_DIR = path.join(DATA_DIR, "users");

const g = globalThis as unknown as {
  bydRegistry?: { stamp: string; data: Registry };
  bydUserState?: Map<string, Map<string, unknown>>;
  bydServer?: { ready: boolean; problem?: Pair };
};

/** Set by instrumentation.ts once the data folder is in the current format. */
export const server = (g.bydServer ??= { ready: false });

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export function registry(): Registry {
  if (!existsSync(/*turbopackIgnore: true*/ REGISTRY_FILE)) return { version: 1, users: [], allowed: [] };
  const st = statSync(/*turbopackIgnore: true*/ REGISTRY_FILE);
  const stamp = `${st.ino}:${st.mtimeMs}:${st.size}`;
  if (g.bydRegistry?.stamp === stamp) return g.bydRegistry.data;
  // A damaged list must stop everything: read as "nobody yet", it would let anyone in as the owner.
  const data = JSON.parse(readFileSync(/*turbopackIgnore: true*/ REGISTRY_FILE, "utf8")) as Registry;
  const valid = data?.version === 1 && Array.isArray(data.users) && Array.isArray(data.allowed) && data.users.every((u) => /^[a-f0-9]{16}$/.test(u.id) && u.email && u.salt);
  if (!valid) throw new Failure(pair("data/users.json is damaged", "data/users.json está danificado"));
  g.bydRegistry = { stamp, data };
  return data;
}

/** Change the list. `fn` works on a copy; nothing is saved if it throws. */
export function updateRegistry<T>(fn: (r: Registry) => T): T {
  const next = structuredClone(registry());
  const result = fn(next);
  writePrivate(REGISTRY_FILE, JSON.stringify(next, null, 2));
  g.bydRegistry = undefined;
  return result;
}

export function getUser(id: UserId): User | undefined {
  return registry().users.find((u) => u.id === id);
}

export function findUser(email: string): User | undefined {
  const e = normalizeEmail(email);
  return registry().users.find((u) => u.email === e);
}

export function newUser(email: string, role: User["role"]): User {
  return { id: randomBytes(8).toString("hex") as UserId, email: normalizeEmail(email), role, salt: randomBytes(16).toString("hex"), createdAt: Date.now() };
}

/** BYD_OWNER_EMAIL, normalised, or null when it is not set. In the cloud it always is (cloudProblem()). */
export const ownerEmail = () => normalizeEmail(process.env.BYD_OWNER_EMAIL ?? "") || null;

/** Who may open Administration and manage people: the account in BYD_OWNER_EMAIL or, on a computer without it, the owner. */
export function isAdmin(user: User): boolean {
  if (user.viewing) return false;
  const fixed = ownerEmail();
  return fixed ? user.email === fixed : user.role === "owner";
}

/** What an e-mail that is not a user yet may become: the owner when there is nobody, a member while there are places. */
export function seatFor(email: string): User["role"] | null {
  const r = registry();
  // On the internet, an empty dashboard must not belong to whoever arrives first.
  if (!r.users.length) return !CLOUD || normalizeEmail(process.env.BYD_OWNER_EMAIL ?? "") === normalizeEmail(email) ? "owner" : null;
  return r.users.length < MAX_USERS ? "member" : null;
}

/** Whether somebody new can join now. */
export function registrationOpen(): boolean {
  const n = registry().users.length;
  return n < MAX_USERS && (n > 0 || !CLOUD);
}

export const CLOSED = pair(`Registration is closed: all ${MAX_USERS} places are taken. If you already have an account, check the e-mail.`, `O registo está fechado: os ${MAX_USERS} lugares estão ocupados. Se já tens conta, confirma o e-mail.`);

/** Add somebody BYD has just accepted. Checked again here, because asking BYD took a while: call it inside changingPeople(). */
export function addUser(email: string): User {
  return updateRegistry((r) => {
    const role = seatFor(email);
    if (!role && r.users.length >= MAX_USERS) throw new Failure(CLOSED);
    if (!role || r.users.some((u) => u.email === normalizeEmail(email))) throw new Failure(pair("Access for this e-mail has changed meanwhile. Try again.", "O acesso deste e-mail mudou entretanto. Tenta de novo."));
    const user = newUser(email, role);
    r.users.push(user);
    r.allowed = r.allowed.filter((a) => a.email !== user.email);
    return user;
  });
}

/** End every session of one person, on every device. */
export function endSessions(id: UserId): void {
  updateRegistry((r) => {
    const u = r.users.find((x) => x.id === id);
    if (u) u.salt = randomBytes(16).toString("hex");
  });
}

/** Take somebody out: they lose access and everything kept about them is deleted. Stop their collector first. */
export function deleteUser(id: UserId): void {
  updateRegistry((r) => {
    const u = r.users.find((x) => x.id === id);
    if (!u) throw new Failure(pair("Person not found.", "Pessoa não encontrada."));
    if (u.role === "owner") throw new Failure(pair("The dashboard's owner can't be removed.", "O dono do painel não pode ser removido."));
    r.users = r.users.filter((x) => x.id !== id);
  });
  const dir = userFile(id);
  dropUserState(id);
  rmSync(/*turbopackIgnore: true*/ dir, { recursive: true, force: true });
  noteDropUser(id);
}

/** Hand the dashboard over to another person who already uses it. */
export function transferOwnership(to: UserId): void {
  updateRegistry((r) => {
    if (!r.users.some((u) => u.id === to)) throw new Failure(pair("Person not found.", "Pessoa não encontrada."));
    for (const u of r.users) u.role = u.id === to ? "owner" : "member";
  });
}

/** A path inside one person's folder. */
export function userFile(id: UserId, ...parts: string[]): string {
  if (!/^[a-f0-9]{16}$/.test(id)) throw new Failure(pair("Invalid user", "Utilizador inválido"));
  return path.join(/*turbopackIgnore: true*/ USERS_DIR, id, ...parts);
}

/** Before writing: somebody just removed must not get their folder back from a reading that was still under way. */
export function prepareUserDir(id: UserId, ...parts: string[]): void {
  if (!getUser(id)) throw new Failure(pair("This user no longer exists", "Este utilizador já não existe"));
  mkdirSync(/*turbopackIgnore: true*/ userFile(id, ...parts), PRIVATE_DIR);
}

/** One person's values in memory. They survive code reloads in development. */
export function userState<T>(id: UserId, name: string, init: () => T): T {
  const all = (g.bydUserState ??= new Map());
  let own = all.get(id);
  if (!own) all.set(id, (own = new Map()));
  if (!own.has(name)) own.set(name, init());
  return own.get(name) as T;
}

export function dropUserState(id: UserId): void {
  g.bydUserState?.delete(id);
}
