import os from "node:os";
import path from "node:path";
import { pair, type Pair } from "@/lib/i18n/lang";

/**
 * Cloud mode (Vercel + Supabase): the server has no disk of its own and there
 * can be several of them, so data/ becomes a temporary copy of what is in
 * Supabase. Everything else keeps reading and writing files; what it writes is
 * also noted here, and mirror.ts sends it before the request is answered.
 * On a computer (no SUPABASE_URL) none of this does anything.
 */
export const CLOUD = !!process.env.SUPABASE_URL?.trim();

/** Variables that are missing for cloud mode, or null. On Vercel, cloud mode is the only one that can work. */
export function cloudProblem(): Pair | null {
  if (!CLOUD && !process.env.VERCEL) return null;
  const missing = ["SUPABASE_URL", "SUPABASE_SECRET_KEY", "BYD_SECRET_KEY", "BYD_OWNER_EMAIL", "CRON_SECRET"].filter((k) => !process.env[k]?.trim());
  return missing.length ? pair(`Environment variables missing on Vercel: ${missing.join(", ")}. After adding them, publish again (Redeploy).`, `Faltam variáveis de ambiente na Vercel: ${missing.join(", ")}. Depois de as juntares, publica de novo (Redeploy).`) : null;
}

export const CLOUD_DIR = path.join(os.tmpdir(), `byd-pulse-${process.pid}`);

interface Queue {
  /** Path inside data/ -> new content, null when deleted. Only the last one counts. */
  docs: Map<string, string | null>;
  lines: { path: string; line: string }[];
  /** People removed: everything of theirs goes. */
  dropped: string[];
}
const g = globalThis as unknown as { bydCloudQueue?: Queue };
export const queue: Queue = (g.bydCloudQueue ??= { docs: new Map(), lines: [], dropped: [] });

const inside = (file: string) => {
  const rel = path.relative(CLOUD_DIR, file).split(path.sep).join("/");
  return rel.startsWith("..") ? null : rel;
};

export function noteWrite(file: string, content: string): void {
  const p = CLOUD ? inside(file) : null;
  if (p) queue.docs.set(p, content);
}

export function noteAppend(file: string, line: string): void {
  const p = CLOUD ? inside(file) : null;
  if (p) queue.lines.push({ path: p, line });
}

export function noteRemove(file: string): void {
  const p = CLOUD ? inside(file) : null;
  if (p) queue.docs.set(p, null);
}

export function noteDropUser(id: string): void {
  if (!CLOUD) return;
  for (const p of queue.docs.keys()) if (p.startsWith(`users/${id}/`)) queue.docs.delete(p);
  queue.lines = queue.lines.filter((l) => !l.path.startsWith(`users/${id}/`));
  queue.dropped.push(id);
}
