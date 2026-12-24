import { CLOUD } from "@/lib/cloud/queue";
import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { analyticsCode } from "@/lib/analytics/person";
import { db, stored } from "@/lib/cloud/mirror";
import { schedulerStatus } from "@/lib/cloud/status";
import { currentUser } from "@/lib/auth/session";
import { loginBlockedUntil } from "@/lib/byd/client";
import { getClient, savedVehicles, signedOut } from "@/lib/byd/service";
import { collectorStatus, stopCollector } from "@/lib/history/collector";
import { readJson } from "@/lib/security/request";
import { setting, travelMode } from "@/lib/settings/store";
import { MAX_USERS, allowEmail, deleteUser, disallowEmail, isAdmin, normalizeEmail, ownerEmail, registry, transferOwnership, userFile, type User, type UserId } from "@/lib/users/registry";
import { legacyState, removeLegacy } from "@/lib/users/upgrade";

/** How somebody's background recording is going. Nothing about their car leaves their own account. */
function status(uid: UserId): "forgotten" | "paused" | "recording" | "stopped" | "travel" {
  if (!setting(uid, "BYD_PASSWORD")) return "forgotten";
  if (travelMode(uid)) return "travel";
  const c = getClient(uid);
  if (!c.hasSession() && loginBlockedUntil(c.config)) return "paused";
  return collectorStatus(uid).running ? "recording" : "stopped";
}

/** What a person's readings and events take, or null when it could not be measured. */
async function storageBytes(uid: UserId): Promise<number | null> {
  try {
    if (CLOUD) return ((await db().rpc("pulse_usage", { p_owner: uid })) as { bytes: number }[]).reduce((sum, r) => sum + Number(r.bytes), 0);
    const dir = userFile(uid, "history");
    if (!existsSync(/*turbopackIgnore: true*/ dir)) return 0;
    return readdirSync(/*turbopackIgnore: true*/ dir).reduce((sum, f) => sum + statSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ dir, f)).size, 0);
  } catch (err) {
    console.error("[administração] espaço ocupado:", (err as Error).message);
    return null;
  }
}

/** What the whole Supabase database takes, as its 500 MB limit counts it. Null when supabase/esquema.sql was not run again. */
async function supabaseBytes(): Promise<number | null> {
  try {
    return Number(await db().rpc("pulse_db_size", {}));
  } catch (err) {
    console.error("[administração] tamanho da base de dados:", (err as Error).message);
    return null;
  }
}

/**
 * How the dashboard is doing for one person. Only counts, times and sizes: no
 * car name, number, position or reading. The text of an error can name the car,
 * so it is only given for the administrator's own readings.
 */
async function person(u: User, me: User) {
  const c = collectorStatus(u.id);
  return {
    id: u.id,
    email: u.email,
    analyticsCode: analyticsCode(u.id),
    role: u.role,
    me: u.id === me.id,
    createdAt: u.createdAt,
    status: status(u.id),
    failing: !!c.lastError,
    ...(u.id === me.id ? { lastError: c.lastError } : {}),
    lastPoll: c.lastPoll,
    pollMinutes: c.pollMinutes,
    cars: savedVehicles(u.id)?.length ?? 0,
    bytes: await storageBytes(u.id),
  };
}

async function state(me: User) {
  const r = registry();
  const [people, dbBytes] = await Promise.all([Promise.all(r.users.map((u) => person(u, me))), CLOUD ? supabaseBytes() : undefined]);
  return {
    max: MAX_USERS,
    people,
    allowed: r.allowed,
    legacy: legacyState(),
    cloud: CLOUD,
    scheduler: CLOUD ? schedulerStatus() : null,
    supabaseBytes: dbBytes,
    /** With BYD_OWNER_EMAIL set, who runs the dashboard is decided there and cannot be handed over here. */
    canTransfer: !ownerEmail(),
  };
}

const onlyAdmin = () => Response.json({ error: "Só o administrador do painel tem acesso a esta página." }, { status: 403 });

export const GET = stored(async () => {
  const user = await currentUser();
  if (!user) return signedOut();
  if (!isAdmin(user)) return onlyAdmin();
  return Response.json(await state(user), { headers: { "Cache-Control": "no-store" } });
});

/** { action: "allow" | "disallow", email }, { action: "remove" | "transfer", id } or { action: "remove-legacy" }. */
export const POST = stored(async (req: Request) => {
  const user = await currentUser();
  if (!user) return signedOut();
  if (!isAdmin(user)) return onlyAdmin();
  const body = await readJson(req);
  const email = typeof body?.email === "string" ? normalizeEmail(body.email) : "";
  const target = registry().users.find((u) => u.id === body?.id);
  try {
    switch (body?.action) {
      case "allow":
        if (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Response.json({ error: "Escreve um e-mail válido." }, { status: 400 });
        allowEmail(email);
        break;
      case "disallow":
        disallowEmail(email);
        break;
      case "remove":
        if (!target || target.role === "owner" || target.id === user.id) return Response.json({ error: "Pessoa não encontrada." }, { status: 400 });
        stopCollector(target.id);
        deleteUser(target.id);
        break;
      case "transfer":
        if (ownerEmail()) return Response.json({ error: "Quem administra o painel é a conta definida em BYD_OWNER_EMAIL. Muda-a lá." }, { status: 400 });
        if (!target || target.id === user.id) return Response.json({ error: "Pessoa não encontrada." }, { status: 400 });
        transferOwnership(target.id);
        return Response.json({ transferred: true });
      case "remove-legacy":
        removeLegacy();
        break;
      default:
        return Response.json({ error: "Ação desconhecida" }, { status: 400 });
    }
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 400 });
  }
  return Response.json(await state(user), { headers: { "Cache-Control": "no-store" } });
});
