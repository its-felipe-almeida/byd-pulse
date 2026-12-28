import { alone, stored } from "@/lib/cloud/mirror";
import { CLOUD } from "@/lib/cloud/queue";
import { currentUser } from "@/lib/auth/session";
import { adminOnly, clearCache, errorMessage, listVehicles, resetByd, signedOut } from "@/lib/byd/service";
import { applySettings } from "@/lib/settings/apply";
import { collectorStatus, restartCollector } from "@/lib/history/collector";
import { record } from "@/lib/live/bus";
import { SETTINGS } from "@/lib/settings/schema";
import { visibleCollector } from "@/lib/byd/visible";
import { settingsView } from "@/lib/settings/store";
import { readJson } from "@/lib/security/request";
import { MEMBER_MIN_POLL } from "@/lib/users/limits";
import { isAdmin, type User } from "@/lib/users/registry";
import { pair, type Pair } from "@/lib/i18n/lang";

const ADMIN_SETTINGS = new Set(SETTINGS.filter((s) => s.admin).map((s) => s.key));

function state(user: User) {
  const admin = isAdmin(user);
  const settings = settingsView(user.id).filter((s) => admin || !ADMIN_SETTINGS.has(s.key));
  return { cloud: CLOUD, role: user.role, settings, collector: visibleCollector(admin, collectorStatus(user.id)) };
}

export const maxDuration = 120;

function validate(user: User, changes: Record<string, unknown>): { ok: Record<string, string | null> } | { error: Pair } {
  const ok: Record<string, string | null> = {};
  for (const [key, raw] of Object.entries(changes)) {
    const def = SETTINGS.find((s) => s.key === key);
    if (!def) return { error: pair("Unknown setting", "Definição desconhecida") };
    if (def.section === "account") return { error: pair(`"${def.label.en}" can only be changed on the login page`, `"${def.label.pt}" só se muda na página de login`) };
    if (raw === null) {
      ok[key] = null;
      continue;
    }
    if (typeof raw !== "string") return { error: pair(`Invalid value in "${def.label.en}"`, `Valor inválido em "${def.label.pt}"`) };
    const v = raw.trim();
    if (v.length > 300) return { error: pair(`"${def.label.en}" is too long`, `"${def.label.pt}" é demasiado longo`) };
    if (def.kind === "secret" && v === "") continue; // empty keeps the current one
    if (def.kind === "number" && v !== "") {
      // Only plain non-negative numbers: no sign, exponent, spaces or letters ("1e3", "-1" and "Infinity" are refused).
      const n = /^\d{1,9}([.,]\d{1,6})?$/.test(v) ? Number(v.replace(",", ".")) : NaN;
      if (!Number.isFinite(n)) return { error: pair(`"${def.label.en}" must be a number`, `"${def.label.pt}" tem de ser um número`) };
      if ((def.min !== undefined && n < def.min) || (def.max !== undefined && n > def.max)) {
        return { error: pair(`"${def.label.en}" must be between ${def.min} and ${def.max}`, `"${def.label.pt}" tem de estar entre ${def.min} e ${def.max}`) };
      }
      if (key === "BYD_POLL_MINUTES" && user.role !== "owner" && n > 0 && n < MEMBER_MIN_POLL) {
        return { error: pair(`"${def.label.en}" must be 0 or at least ${MEMBER_MIN_POLL} minutes`, `"${def.label.pt}" tem de ser 0 ou pelo menos ${MEMBER_MIN_POLL} minutos`) };
      }
      ok[key] = String(n);
      continue;
    }
    if (def.kind === "select" && def.options && !def.options.some((o) => o.value === v)) return { error: pair(`Invalid option in "${def.label.en}"`, `Opção inválida em "${def.label.pt}"`) };
    if (def.kind === "toggle" && v !== "0" && v !== "1") return { error: pair(`Invalid value in "${def.label.en}"`, `Valor inválido em "${def.label.pt}"`) };
    ok[key] = v;
  }
  return { ok };
}

export const GET = stored(async () => {
  const user = await currentUser();
  if (!user) return signedOut();
  return Response.json(state(user), { headers: { "Cache-Control": "no-store" } });
});

export const PUT = stored(async (req: Request) => {
  const user = await currentUser();
  if (!user) return signedOut();
  const body = (await readJson(req)) as { changes?: Record<string, unknown> } | null;
  if (!body?.changes || typeof body.changes !== "object") return Response.json({ error: pair("Invalid request", "Pedido inválido") }, { status: 400 });
  if (!isAdmin(user) && Object.keys(body.changes).some((k) => ADMIN_SETTINGS.has(k))) return adminOnly();
  const checked = validate(user, body.changes);
  if ("error" in checked) return Response.json({ error: checked.error }, { status: 400 });

  const res = await applySettings(user.id, checked.ok);
  if (!res.ok) return Response.json({ error: pair(`${res.error.en}. Nothing was changed.`, `${res.error.pt}. Nada foi alterado.`) }, { status: 400 });
  const { changed, relogin } = res;
  return Response.json({ ...state(user), changed, relogin }, { headers: { "Cache-Control": "no-store" } });
});

/** Maintenance of the administrator's own account (Administration). */
export const POST = stored(async (req: Request) => {
  const user = await currentUser();
  if (!user) return signedOut();
  if (!isAdmin(user)) return adminOnly();
  const body = (await readJson(req)) as { action?: string } | null;
  if (body?.action === "clear-cache") {
    const n = clearCache(user.id);
    record(user.id, { vin: null, source: "system", event: "settings", summary: pair("Cache cleared: the next reading asks the car", "Cache limpa: a próxima leitura pergunta ao carro") });
    return Response.json({ ...state(user), cleared: n });
  }
  if (body?.action === "test-login") {
    try {
      const turn = await alone(user.id, 45_000, async () => {
        resetByd(user.id);
        return listVehicles(user.id, true);
      });
      if (!turn) return Response.json({ ok: false, error: pair("the dashboard is reading the car right now. Try again in a minute", "o painel está a ler o carro neste momento. Tenta de novo daqui a um minuto") }, { status: 503 });
      return Response.json({ ok: true, vehicles: turn.value.vehicles.length });
    } catch (err) {
      return Response.json({ ok: false, error: errorMessage(err) }, { status: 502 });
    }
  }
  if (body?.action === "restart-collector") {
    restartCollector(user.id);
    return Response.json(state(user));
  }
  return Response.json({ error: pair("Unknown action", "Ação desconhecida") }, { status: 400 });
});
