import { CLOUD } from "@/lib/cloud/queue";
import { stored } from "@/lib/cloud/mirror";
import { currentUser } from "@/lib/auth/session";
import { loginBlockedUntil } from "@/lib/byd/client";
import { isDemoMode } from "@/lib/byd/config";
import { getClient, signedOut } from "@/lib/byd/service";
import { collectorStatus, stopCollector } from "@/lib/history/collector";
import { readJson } from "@/lib/security/request";
import { setting } from "@/lib/settings/store";
import { MAX_USERS, allowEmail, deleteUser, disallowEmail, normalizeEmail, registry, transferOwnership, type User, type UserId } from "@/lib/users/registry";
import { legacyState, removeLegacy } from "@/lib/users/upgrade";

/** How somebody's background recording is going. Nothing about their car leaves their own account. */
function status(uid: UserId): "forgotten" | "paused" | "recording" | "stopped" {
  if (!setting(uid, "BYD_PASSWORD")) return "forgotten";
  if (isDemoMode(uid)) return "stopped";
  const c = getClient(uid);
  if (!c.hasSession() && loginBlockedUntil(c.config)) return "paused";
  return collectorStatus(uid).running ? "recording" : "stopped";
}

function state(me: User) {
  const r = registry();
  return {
    max: MAX_USERS,
    people: r.users.map((u) => ({ id: u.id, email: u.email, role: u.role, me: u.id === me.id, createdAt: u.createdAt, status: status(u.id) })),
    allowed: r.allowed,
    legacy: legacyState(),
    cloud: CLOUD,
  };
}

const onlyOwner = () => Response.json({ error: "Só o dono do painel pode gerir as pessoas." }, { status: 403 });

export const GET = stored(async () => {
  const user = await currentUser();
  if (!user) return signedOut();
  if (user.role !== "owner") return onlyOwner();
  return Response.json(state(user));
});

/** { action: "allow" | "disallow", email }, { action: "remove" | "transfer", id } or { action: "remove-legacy" }. */
export const POST = stored(async (req: Request) => {
  const user = await currentUser();
  if (!user) return signedOut();
  if (user.role !== "owner") return onlyOwner();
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
        if (!target || target.role === "owner") return Response.json({ error: "Pessoa não encontrada." }, { status: 400 });
        stopCollector(target.id);
        deleteUser(target.id);
        break;
      case "transfer":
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
  return Response.json(state(user));
});
