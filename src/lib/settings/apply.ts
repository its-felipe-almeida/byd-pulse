import "server-only";
import { BydClient } from "@/lib/byd/client";
import { hasAccount, loadConfig } from "@/lib/byd/config";
import { errorMessage, keepVehicles, listVehicles, resetByd } from "@/lib/byd/service";
import type { Json } from "@/lib/byd/types";
import { changingPeople } from "@/lib/cloud/mirror";
import { restartCollector } from "@/lib/history/collector";
import { noteTravel } from "@/lib/history/travel";
import { record } from "@/lib/live/bus";
import { addUser, endSessions, getUser, type User, type UserId } from "@/lib/users/registry";
import { adoptLegacyHistory } from "@/lib/users/upgrade";
import { SETTINGS } from "./schema";
import { pageValues, replacePageValues, saveSettings, setting, travelMode } from "./store";

type Result = { ok: true; user: User } | { ok: false; error: string };

/**
 * Save an account from the login page once BYD has accepted it. Until then
 * nothing is saved, so somebody guessing passwords cannot disturb the BYD
 * session or the background collector of anybody.
 */
export async function applyLogin(user: User | null, changes: Record<string, string | null>): Promise<Result> {
  const uid = user?.id ?? null;
  const def = (key: string) => SETTINGS.find((s) => s.key === key);
  const changed = Object.entries(changes).filter(([k, v]) => v !== null && v !== (setting(uid, k) || def(k)?.fallback)).map(([k]) => k);
  const relogin = !user || changed.some((k) => def(k)?.relogin);
  let checked: BydClient | undefined;
  let vehicles: Json[] | undefined;
  if (relogin) {
    try {
      checked = new BydClient(loadConfig(uid, changes));
      await checked.checkLogin();
      // Somebody new only joins when BYD also shows their cars.
      if (!user) vehicles = await checked.getVehicles();
    } catch (err) {
      return { ok: false, error: `A BYD não aceitou este login: ${errorMessage(err)}` };
    }
  }
  if (!user) {
    // A BYD account is free, a place here is not: without a car there would be nothing to show.
    if (!vehicles!.length) return { ok: false, error: "Esta conta BYD não tem nenhum carro associado." };
    try {
      return await changingPeople(() => {
        const joined = addUser(changes.BYD_USERNAME!);
        saveSettings(joined.id, changes);
        checked!.keepSession(joined.id);
        keepVehicles(joined.id, vehicles!);
        adoptLegacyHistory(joined);
        restartCollector(joined.id);
        return { ok: true, user: joined };
      });
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    }
  }
  checked?.keepSession(user.id);
  // Values that already apply are left alone, so signing in again never contacts BYD.
  const account = ["BYD_USERNAME", "BYD_PASSWORD"];
  const res = await applySettings(user.id, Object.fromEntries(Object.entries(changes).filter(([k, v]) => v === null || changed.includes(k) || account.includes(k))));
  if (!res.ok) return res;
  // A new password ends the sessions opened with the old one.
  if (changed.includes("BYD_PASSWORD")) await changingPeople(() => endSessions(user.id));
  const now = getUser(user.id);
  return now ? { ok: true, user: now } : { ok: false, error: "O acesso deste e-mail mudou entretanto. Tenta de novo." };
}

/**
 * Save settings and apply them now. Changes that need BYD are tested against it
 * first; if BYD refuses, the old values are put back and nothing changes.
 */
export async function applySettings(
  uid: UserId,
  changes: Record<string, string | null>,
): Promise<{ ok: true; changed: string[]; relogin: boolean; vehicles?: number } | { ok: false; error: string }> {
  const before = pageValues(uid);
  const wasTravelling = travelMode(uid);
  const changed = saveSettings(uid, changes);
  const defs = SETTINGS.filter((s) => changed.includes(s.key));
  const relogin = defs.some((d) => d.relogin);
  const restart = defs.some((d) => d.restart);
  let vehicles: number | undefined;
  if (relogin) {
    resetByd(uid);
    if (hasAccount(uid)) {
      try {
        vehicles = (await listVehicles(uid, true)).vehicles.length;
      } catch (err) {
        replacePageValues(uid, before);
        resetByd(uid);
        return { ok: false, error: `A BYD recusou o login: ${errorMessage(err)}` };
      }
    }
  }
  const travelling = travelMode(uid);
  if (travelling !== wasTravelling) noteTravel(uid, travelling);
  if (restart) restartCollector(uid);
  if (changed.length) {
    const names = defs.filter((d) => d.kind !== "secret").map((d) => (d.key === "BYD_TRAVEL_MODE" ? travelling ? "Modo Viagem ligado" : "Modo Viagem desligado" : d.label.pt));
    if (defs.some((d) => d.kind === "secret")) names.push("palavra-passe");
    record(uid, { vin: null, source: "system", event: "settings", summary: `Definições alteradas: ${names.join(", ")}` });
  }
  return { ok: true, changed, relogin, vehicles };
}
