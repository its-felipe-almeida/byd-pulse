import { createHash } from "node:crypto";
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DATA_DIR, PRIVATE_DIR, writePrivate } from "@/lib/security/files";
import { seal } from "@/lib/security/secret";
import { sealSettings } from "@/lib/settings/store";
import { REGISTRY_FILE, USERS_DIR, newUser, normalizeEmail, registry, server, updateRegistry, userFile, type User } from "./registry";
import { pair } from "@/lib/i18n/lang";
import { Failure, messageOf } from "@/lib/i18n/message";

/**
 * Brings the data of the single-user version (data/settings.json, data/history/…)
 * into the owner's folder. Runs when the server starts, never on a code reload.
 *
 *  1. The old files are copied to data/backups/ and the copy is checked.
 *  2. The owner's folder is built under a temporary name.
 *  3. Writing data/users.json is the single step that makes it count. Stopped
 *     before it, the next start begins again; after it, the next start finishes.
 *
 * The old files are only read, never changed, so the previous version still
 * works. While they exist, readings it saved since then are added at each
 * start. The owner deletes them in Administration when going back is not needed.
 */
const FILES = ["settings.json", "byd-session.json", "byd-login-block.json", "vehicles.json"];
const old = (...p: string[]) => path.join(/*turbopackIgnore: true*/ DATA_DIR, ...p);
const inside = (dir: string, ...p: string[]) => path.join(/*turbopackIgnore: true*/ dir, ...p);
/** Left by scripts/nuvem.mjs once the data is in Supabase. */
const MOVED = path.join(DATA_DIR, "moved-to-cloud.json");
const BACKUPS = path.join(DATA_DIR, "backups");

const read = (file: string) => readFileSync(/*turbopackIgnore: true*/ file, "utf8");
const list = (dir: string) => (existsSync(/*turbopackIgnore: true*/ dir) ? readdirSync(/*turbopackIgnore: true*/ dir) : []);
const hash = (file: string) => createHash("sha256").update(readFileSync(/*turbopackIgnore: true*/ file)).digest("hex");
const copy = (from: string, to: string) => copyFileSync(/*turbopackIgnore: true*/ from, /*turbopackIgnore: true*/ to);
const historyFiles = () => list(old("history")).filter((f) => f.endsWith(".jsonl"));

function stamp(file: string): string {
  const st = statSync(/*turbopackIgnore: true*/ file);
  return `${st.size}:${st.mtimeMs}`;
}

/** Files of the single-user version that are still here. */
function legacyFiles(): string[] {
  return [...FILES.filter((f) => existsSync(/*turbopackIgnore: true*/ old(f))), ...historyFiles().map((f) => path.join("history", f))];
}

function backup(files: string[]): string {
  const name = `before-multi-user-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  const tmp = inside(BACKUPS, `.${name}`);
  mkdirSync(/*turbopackIgnore: true*/ inside(tmp, "history"), PRIVATE_DIR);
  const extra = ["session.key", "revoked-sessions.json"].filter((f) => existsSync(/*turbopackIgnore: true*/ old(f)));
  for (const f of [...files, ...extra]) {
    copy(old(f), inside(tmp, f));
    if (hash(old(f)) !== hash(inside(tmp, f))) throw new Failure(pair(`The backup of data/${f} doesn't match the original (is the old dashboard still running?)`, `A cópia de segurança de data/${f} não ficou igual ao original (o painel antigo ainda está a correr?)`));
  }
  renameSync(/*turbopackIgnore: true*/ tmp, inside(BACKUPS, name));
  return name;
}

function legacySettings(): Record<string, string> {
  if (!existsSync(/*turbopackIgnore: true*/ old("settings.json"))) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(JSON.parse(read(old("settings.json"))) as Record<string, unknown>)) if (typeof v === "string") out[k] = v;
  return out;
}

/** The account the single-user version was using, from the page or from .env.local. */
function legacyAccount(): string | null {
  const s = legacySettings();
  const user = (s.BYD_USERNAME ?? process.env.BYD_USERNAME ?? "").trim();
  const password = (s.BYD_PASSWORD ?? (process.env.BYD_PASSWORD_BASE64 || process.env.BYD_PASSWORD) ?? "").trim();
  return user && password ? normalizeEmail(user) : null;
}

/** Copy the old files into `dir`, in the current format. */
function convert(user: User, dir: string, withAccount: boolean): void {
  mkdirSync(/*turbopackIgnore: true*/ inside(dir, "history"), PRIVATE_DIR);
  for (const f of historyFiles()) copy(old("history", f), inside(dir, "history", f));
  if (!withAccount) return;
  if (existsSync(/*turbopackIgnore: true*/ old("settings.json"))) writePrivate(inside(dir, "settings.json"), sealSettings(user.id, legacySettings()));
  if (existsSync(/*turbopackIgnore: true*/ old("byd-session.json"))) writePrivate(inside(dir, "byd-session"), seal(read(old("byd-session.json")), `${user.id}:session`));
  for (const f of ["byd-login-block.json", "vehicles.json"]) if (existsSync(/*turbopackIgnore: true*/ old(f))) copy(old(f), inside(dir, f));
}

const signatures = () => Object.fromEntries(historyFiles().map((f) => [f, stamp(old("history", f))]));

/** Lines of both files, oldest first. Readings are the same when the car's time is; events when time, origin and type are. */
function merge(current: string, legacy: string, events: boolean): string {
  const seen = new Map<string, { t: number; line: string }>();
  for (const line of [...current.split("\n"), ...legacy.split("\n")]) {
    if (!line.trim()) continue;
    try {
      const v = JSON.parse(line) as { t: number; at: number; source: string; event: string };
      const key = events ? `${v.at}|${v.source}|${v.event}` : String(v.t);
      if (!seen.has(key)) seen.set(key, { t: events ? v.at : v.t, line });
    } catch {
      // A line cut short by a crash.
    }
  }
  const rows = [...seen.values()].sort((a, b) => a.t - b.t);
  // Both versions numbered their events: number them again.
  return rows.map((r, i) => (events ? JSON.stringify({ ...JSON.parse(r.line), id: i + 1 }) : r.line) + "\n").join("");
}

/** Add what the old version recorded since the last start of this one. */
function syncHistory(owner: User): void {
  const known = registry().legacy?.files ?? {};
  const now = signatures();
  const changed = Object.keys(now).filter((f) => known[f] !== now[f]);
  if (!changed.length) return;
  const account = legacyAccount();
  if (account && account !== owner.email) return; // the old version moved to another account
  for (const f of changed) {
    const file = userFile(owner.id, "history", f);
    const mine = existsSync(/*turbopackIgnore: true*/ file) ? read(file) : "";
    writePrivate(file, merge(mine, read(old("history", f)), f === "events.jsonl"));
  }
  updateRegistry((r) => void (r.legacy = { backup: r.legacy?.backup ?? null, files: now }));
}

/** Give the first person who signs in the history found without an account. */
export function adoptLegacyHistory(owner: User): void {
  if (owner.role !== "owner" || !historyFiles().length || registry().users.length !== 1) return;
  convert(owner, userFile(owner.id), false);
  updateRegistry((r) => void (r.legacy = { backup: r.legacy?.backup ?? null, files: signatures() }));
}

/** Personal data stays out of git also on branches whose .gitignore does not know these files. */
const GITIGNORE = "*\n!bangcle_tables.bin\n!PYBYD_LICENSE\n";

function upgrade(): void {
  if (!existsSync(/*turbopackIgnore: true*/ old(".gitignore"))) writePrivate(old(".gitignore"), GITIGNORE);
  // Finish or drop a folder left by an interrupted start.
  for (const f of list(USERS_DIR)) {
    if (!f.startsWith(".new-")) continue;
    const id = f.slice(5);
    if (registry().users.some((u) => u.id === id)) renameSync(/*turbopackIgnore: true*/ inside(USERS_DIR, f), inside(USERS_DIR, id));
    else rmSync(/*turbopackIgnore: true*/ inside(USERS_DIR, f), { recursive: true, force: true });
  }
  for (const f of list(BACKUPS)) if (f.startsWith(".before-")) rmSync(/*turbopackIgnore: true*/ inside(BACKUPS, f), { recursive: true, force: true });

  if (existsSync(/*turbopackIgnore: true*/ REGISTRY_FILE)) {
    const owner = registry().users.find((u) => u.role === "owner");
    if (owner) syncHistory(owner);
    return;
  }
  if (list(USERS_DIR).length) throw new Failure(pair("The file data/users.json is missing, but there is people's data in data/users. Restore it from a backup", "Falta o ficheiro data/users.json, mas há dados de pessoas em data/users. Repõe-no a partir de uma cópia de segurança"));

  const files = legacyFiles();
  const saved = files.length ? backup(files) : null;
  const legacy = files.length ? { backup: saved, files: signatures() } : undefined;
  const account = legacyAccount();
  if (!account) {
    updateRegistry((r) => void (r.legacy = legacy && { ...legacy, files: {} }));
    return;
  }
  const owner = newUser(account, "owner");
  const tmp = inside(USERS_DIR, `.new-${owner.id}`);
  convert(owner, tmp, true);
  updateRegistry((r) => {
    r.users.push(owner);
    r.legacy = legacy;
  });
  renameSync(/*turbopackIgnore: true*/ tmp, userFile(owner.id));
  if (saved) console.log(`[byd-pulse] dados passados para vários utilizadores; cópia de segurança em data/backups/${saved}`);
}

/** Only one process at a time. A lock left by a process that died is ignored. */
function locked(fn: () => void): void {
  const file = path.join(DATA_DIR, ".upgrade.lock");
  mkdirSync(/*turbopackIgnore: true*/ DATA_DIR, PRIVATE_DIR);
  if (existsSync(/*turbopackIgnore: true*/ file)) {
    const pid = Number(read(file));
    let running = false;
    try {
      running = pid > 0 && pid !== process.pid && process.kill(pid, 0);
    } catch {}
    if (running) throw new Failure(pair("Another process of the dashboard is preparing the data", "Outro processo do painel está a preparar os dados"));
    rmSync(/*turbopackIgnore: true*/ file, { force: true });
  }
  const fd = openSync(/*turbopackIgnore: true*/ file, "wx", 0o600);
  try {
    writeFileSync(fd, String(process.pid));
    fn();
  } finally {
    closeSync(fd);
    rmSync(/*turbopackIgnore: true*/ file, { force: true });
  }
}

/**
 * Called once by instrumentation.ts. Until it succeeds, proxy.ts answers every
 * request with the reason, so no page works on half-prepared data.
 */
export function prepareData(): void {
  if (server.ready) return; // a code reload in development
  // The single-user version is still running in this process (the code changed
  // under `next dev`): its timers would keep writing to the old files.
  const g = globalThis as unknown as { bydLive?: unknown; bydCollector?: unknown; bydSettings?: unknown };
  if (g.bydLive || g.bydCollector || g.bydSettings) {
    server.problem = pair("The dashboard was updated. Stop the server (Ctrl+C) and start it again to finish.", "O painel foi atualizado. Para o servidor (Ctrl+C) e volta a arrancá-lo para concluir.");
    return;
  }
  if (existsSync(/*turbopackIgnore: true*/ MOVED)) {
    server.problem = pair("This dashboard's data moved to the cloud, and that is where it runs. Two dashboards talking to BYD would end each other's session. To use this computer again, see docs/vercel.md.", "Os dados deste painel passaram para a nuvem, e é lá que ele está a funcionar. Dois painéis a falar com a BYD terminavam a sessão um do outro. Para voltar a usar este computador, vê docs/vercel.md.");
    return;
  }
  try {
    locked(upgrade);
    registry();
    server.ready = true;
    server.problem = undefined;
  } catch (err) {
    const why = messageOf(err);
    server.problem = pair(`The data couldn't be prepared: ${why.en}. Nothing was deleted.`, `Não foi possível preparar os dados: ${why.pt}. Nada foi apagado.`);
    console.error("[byd-pulse]", server.problem.en);
  }
}

/** What is left of the single-user version, for the Administration page. */
export function legacyState(): { present: boolean; backup: string | null } {
  return { present: legacyFiles().length > 0, backup: registry().legacy?.backup ?? null };
}

/** Delete the old files, which hold the password in plain text, and take it out of the backup. The history stays in the backup. */
export function removeLegacy(): void {
  const known = registry().legacy?.files ?? {};
  const now = signatures();
  if (Object.keys(now).some((f) => known[f] !== now[f])) throw new Failure(pair("The previous version saved data meanwhile. Restart the dashboard to add it, and try again.", "A versão anterior gravou dados entretanto. Reinicia o painel para os juntar e tenta de novo."));
  for (const b of list(BACKUPS)) {
    const settings = inside(BACKUPS, b, "settings.json");
    if (existsSync(/*turbopackIgnore: true*/ settings)) {
      const s = JSON.parse(read(settings)) as Record<string, unknown>;
      delete s.BYD_PASSWORD;
      writePrivate(settings, JSON.stringify(s, null, 2));
    }
    rmSync(/*turbopackIgnore: true*/ inside(BACKUPS, b, "byd-session.json"), { force: true });
  }
  for (const f of legacyFiles()) rmSync(/*turbopackIgnore: true*/ old(f), { force: true });
  if (existsSync(/*turbopackIgnore: true*/ old("history")) && !list(old("history")).length) rmSync(/*turbopackIgnore: true*/ old("history"), { recursive: true });
}
