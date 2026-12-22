import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { isDemoMode } from "@/lib/byd/config";
import { clearCache, errorMessage, listVehicles, resetByd } from "@/lib/byd/service";
import { applySettings } from "@/lib/settings/apply";
import { collectorStatus, restartCollector } from "@/lib/history/collector";
import { record } from "@/lib/live/bus";
import { SETTINGS } from "@/lib/settings/schema";
import { settingsView } from "@/lib/settings/store";
import { readJson } from "@/lib/security/request";

const DATA = path.join(process.cwd(), "data", "history");

function storage() {
  let files = 0;
  let bytes = 0;
  let eventsBytes = 0;
  if (existsSync(DATA)) {
    for (const f of readdirSync(DATA)) {
      const size = statSync(path.join(DATA, f)).size;
      if (f === "events.jsonl") eventsBytes = size;
      else if (f.endsWith(".jsonl")) {
        files++;
        bytes += size;
      }
    }
  }
  return { historyFiles: files, historyBytes: bytes, eventsBytes };
}

function state() {
  return { settings: settingsView(), demo: isDemoMode(), collector: collectorStatus(), storage: storage() };
}

function validate(changes: Record<string, unknown>): { ok: Record<string, string | null> } | { error: string } {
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
      const n = Number(v.replace(",", "."));
      if (!Number.isFinite(n)) return { error: `"${def.label}" tem de ser um número` };
      if ((def.min !== undefined && n < def.min) || (def.max !== undefined && n > def.max)) {
        return { error: `"${def.label}" tem de estar entre ${def.min} e ${def.max}` };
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

export async function GET() {
  return Response.json(state(), { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(req: Request) {
  const body = (await readJson(req)) as { changes?: Record<string, unknown> } | null;
  if (!body?.changes || typeof body.changes !== "object") return Response.json({ error: "Pedido inválido" }, { status: 400 });
  const checked = validate(body.changes);
  if ("error" in checked) return Response.json({ error: checked.error }, { status: 400 });

  const res = await applySettings(checked.ok);
  if (!res.ok) return Response.json({ error: `${res.error}. Nada foi alterado.` }, { status: 400 });
  const { changed, relogin } = res;
  return Response.json({ ...state(), changed, relogin }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const body = (await readJson(req)) as { action?: string } | null;
  if (body?.action === "clear-cache") {
    const n = clearCache();
    record({ vin: null, source: "system", event: "settings", summary: "Cache limpa: a próxima leitura pergunta ao carro" });
    return Response.json({ ...state(), cleared: n });
  }
  if (body?.action === "test-login") {
    if (isDemoMode()) return Response.json({ ok: true, demo: true, vehicles: 0 });
    try {
      resetByd();
      const { vehicles } = await listVehicles(true);
      return Response.json({ ok: true, vehicles: vehicles.length });
    } catch (err) {
      return Response.json({ ok: false, error: errorMessage(err) }, { status: 502 });
    }
  }
  if (body?.action === "restart-collector") {
    restartCollector();
    return Response.json(state());
  }
  return Response.json({ error: "Ação desconhecida" }, { status: 400 });
}
