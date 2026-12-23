import { alone, db, stored } from "@/lib/cloud/mirror";
import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { CLOUD } from "@/lib/cloud/queue";
import { isDemoMode } from "@/lib/byd/config";
import { currentUser } from "@/lib/auth/session";
import { clearCache, errorMessage, listVehicles, resetByd, signedOut } from "@/lib/byd/service";
import { applySettings } from "@/lib/settings/apply";
import { collectorStatus, restartCollector } from "@/lib/history/collector";
import { record } from "@/lib/live/bus";
import { SETTINGS } from "@/lib/settings/schema";
import { settingsView } from "@/lib/settings/store";
import { readJson } from "@/lib/security/request";
import { MEMBER_MIN_POLL, userFile, type User, type UserId } from "@/lib/users/registry";

async function storage(uid: UserId) {
  if (CLOUD) {
    const rows = (await db().rpc("pulse_usage", { p_owner: uid })) as { kind: "h" | "e"; files: number; bytes: number }[];
    const of = (kind: string) => rows.find((r) => r.kind === kind);
    return { historyFiles: of("h")?.files ?? 0, historyBytes: of("h")?.bytes ?? 0, eventsBytes: of("e")?.bytes ?? 0 };
  }
  const DATA = userFile(uid, "history");
  let files = 0;
  let bytes = 0;
  let eventsBytes = 0;
  if (existsSync(/*turbopackIgnore: true*/ DATA)) {
    for (const f of readdirSync(/*turbopackIgnore: true*/ DATA)) {
      const size = statSync(/*turbopackIgnore: true*/ path.join(DATA, f)).size;
      if (f === "events.jsonl") eventsBytes = size;
      else if (f.endsWith(".jsonl")) {
        files++;
        bytes += size;
      }
    }
  }
  return { historyFiles: files, historyBytes: bytes, eventsBytes };
}

async function state(user: User) {
  return { cloud: CLOUD, role: user.role, settings: settingsView(user.id), demo: isDemoMode(user.id), collector: collectorStatus(user.id), storage: await storage(user.id) };
}

export const maxDuration = 120;

function validate(user: User, changes: Record<string, unknown>): { ok: Record<string, string | null> } | { error: string } {
  const ok: Record<string, string | null> = {};
  for (const [key, raw] of Object.entries(changes)) {
    const def = SETTINGS.find((s) => s.key === key);
    if (!def) return { error: "Definição desconhecida" };
    if (def.section === "account") return { error: `"${def.label}" só se muda na página de login` };
    if (raw === null) {
      ok[key] = null;
      continue;
    }
    if (typeof raw !== "string") return { error: `Valor inválido em "${def.label}"` };
    const v = raw.trim();
    if (v.length > 300) return { error: `"${def.label}" é demasiado longo` };
    if (def.kind === "secret" && v === "") continue; // empty keeps the current one
    if (def.kind === "number" && v !== "") {
      // Only plain non-negative numbers: no sign, exponent, spaces or letters ("1e3", "-1" and "Infinity" are refused).
      const n = /^\d{1,9}([.,]\d{1,6})?$/.test(v) ? Number(v.replace(",", ".")) : NaN;
      if (!Number.isFinite(n)) return { error: `"${def.label}" tem de ser um número` };
      if ((def.min !== undefined && n < def.min) || (def.max !== undefined && n > def.max)) {
        return { error: `"${def.label}" tem de estar entre ${def.min} e ${def.max}` };
      }
      if (key === "BYD_POLL_MINUTES" && user.role !== "owner" && n > 0 && n < MEMBER_MIN_POLL) {
        return { error: `"${def.label}" tem de ser 0 ou pelo menos ${MEMBER_MIN_POLL} minutos` };
      }
      ok[key] = String(n);
      continue;
    }
    if (def.kind === "select" && def.options && !def.options.some((o) => o.value === v)) return { error: `Opção inválida em "${def.label}"` };
    if (def.kind === "toggle" && v !== "0" && v !== "1") return { error: `Valor inválido em "${def.label}"` };
    ok[key] = v;
  }
  return { ok };
}

export const GET = stored(async () => {
  const user = await currentUser();
  if (!user) return signedOut();
  return Response.json(await state(user), { headers: { "Cache-Control": "no-store" } });
});

export const PUT = stored(async (req: Request) => {
  const user = await currentUser();
  if (!user) return signedOut();
  const body = (await readJson(req)) as { changes?: Record<string, unknown> } | null;
  if (!body?.changes || typeof body.changes !== "object") return Response.json({ error: "Pedido inválido" }, { status: 400 });
  const checked = validate(user, body.changes);
  if ("error" in checked) return Response.json({ error: checked.error }, { status: 400 });

  const res = await applySettings(user.id, checked.ok);
  if (!res.ok) return Response.json({ error: `${res.error}. Nada foi alterado.` }, { status: 400 });
  const { changed, relogin } = res;
  return Response.json({ ...(await state(user)), changed, relogin }, { headers: { "Cache-Control": "no-store" } });
});

export const POST = stored(async (req: Request) => {
  const user = await currentUser();
  if (!user) return signedOut();
  const body = (await readJson(req)) as { action?: string } | null;
  if (body?.action === "clear-cache") {
    const n = clearCache(user.id);
    record(user.id, { vin: null, source: "system", event: "settings", summary: "Cache limpa: a próxima leitura pergunta ao carro" });
    return Response.json({ ...(await state(user)), cleared: n });
  }
  if (body?.action === "test-login") {
    if (isDemoMode(user.id)) return Response.json({ ok: true, demo: true, vehicles: 0 });
    try {
      const turn = await alone(user.id, 45_000, async () => {
        resetByd(user.id);
        return listVehicles(user.id, true);
      });
      if (!turn) return Response.json({ ok: false, error: "o painel está a ler o carro neste momento. Tenta de novo daqui a um minuto" }, { status: 503 });
      return Response.json({ ok: true, vehicles: turn.value.vehicles.length });
    } catch (err) {
      return Response.json({ ok: false, error: errorMessage(err) }, { status: 502 });
    }
  }
  if (body?.action === "restart-collector") {
    restartCollector(user.id);
    return Response.json(await state(user));
  }
  return Response.json({ error: "Ação desconhecida" }, { status: 400 });
});
