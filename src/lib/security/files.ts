import { chmodSync, existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

/** Personal files (password, sessions, GPS history) are only for the user who runs the server. */
export const PRIVATE_FILE = { mode: 0o600 };
export const PRIVATE_DIR = { recursive: true, mode: 0o700 };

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
  const data = path.join(/*turbopackIgnore: true*/ process.cwd(), "data");
  if (existsSync(data)) lock(data);
  const env = path.join(/*turbopackIgnore: true*/ process.cwd(), ".env.local");
  if (existsSync(env)) lock(env);
}
