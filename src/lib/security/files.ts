import { appendFileSync, chmodSync, closeSync, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { CLOUD, CLOUD_DIR, noteAppend, noteRemove, noteWrite } from "@/lib/cloud/queue";

/** Personal files (password, sessions, GPS history) are only for the user who runs the server. */
export const PRIVATE_FILE = { mode: 0o600 };
export const PRIVATE_DIR = { recursive: true, mode: 0o700 };

/** In the cloud, a temporary copy of what is in Supabase (cloud/queue.ts). */
export const DATA_DIR = CLOUD ? CLOUD_DIR : path.join(/*turbopackIgnore: true*/ process.cwd(), "data");

/** Replace a private file in one step: a crash leaves the old one or the new one, never half of it. */
export function writePrivate(file: string, content: string): void {
  mkdirSync(path.dirname(file), PRIVATE_DIR);
  const tmp = `${file}.tmp`;
  const fd = openSync(tmp, "w", 0o600);
  try {
    writeFileSync(fd, content);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(tmp, file);
  noteWrite(file, content);
}

/** Add one line to a private file. */
export function appendPrivate(file: string, line: string): void {
  appendFileSync(/*turbopackIgnore: true*/ file, line + "\n", PRIVATE_FILE);
  noteAppend(file, line);
}

export function removePrivate(file: string): void {
  rmSync(/*turbopackIgnore: true*/ file, { force: true });
  noteRemove(file);
}

/** Fix files written before the modes above, or copied from another machine. */
export function protectDataFiles(): void {
  const lock = (p: string) => {
    try {
      const st = statSync(p);
      const mode = st.isDirectory() ? 0o700 : 0o600;
      if ((st.mode & 0o777) !== mode) chmodSync(p, mode);
      if (st.isDirectory()) for (const f of readdirSync(p)) lock(path.join(p, f));
    } catch {
      // Best effort: some disks have no permissions.
    }
  };
  if (existsSync(DATA_DIR)) lock(DATA_DIR);
  const env = path.join(/*turbopackIgnore: true*/ process.cwd(), ".env.local");
  if (existsSync(env)) lock(env);
}
