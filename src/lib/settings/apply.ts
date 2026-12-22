import "server-only";
import { BydClient } from "@/lib/byd/client";
import { isDemoMode, loadConfig } from "@/lib/byd/config";
import { errorMessage, forgetAccountData, listVehicles, resetByd } from "@/lib/byd/service";
import { restartCollector } from "@/lib/history/collector";
import { record } from "@/lib/live/bus";
import { SETTINGS } from "./schema";
import { flag, pageValues, replacePageValues, saveSettings, setting } from "./store";

/**
 * Save an account from the login page once BYD has accepted it. Until then the
 * saved account, its BYD session and the background collector are untouched, so
 * somebody guessing passwords cannot disturb them.
 */
export async function applyLogin(changes: Record<string, string | null>): Promise<{ ok: true; accountChanged: boolean } | { ok: false; error: string }> {
  const demo = "BYD_DEMO" in changes ? false : flag("BYD_DEMO");
  const def = (key: string) => SETTINGS.find((s) => s.key === key);
  const changed = Object.entries(changes).filter(([k, v]) => v !== null && v !== (setting(k) || def(k)?.fallback)).map(([k]) => k);
  const relogin = changed.some((k) => def(k)?.relogin);
  if (demo && relogin) {
    // Demo mode never talks to BYD, so it cannot vouch for a login.
    return { ok: false, error: "O modo de demonstração está ligado (BYD_DEMO no .env.local), por isso não é possível confirmar o login na BYD" };
  }
  let checked: BydClient | undefined;
  if (relogin) {
    try {
      checked = new BydClient(loadConfig(changes));
      await checked.checkLogin();
    } catch (err) {
      return { ok: false, error: `A BYD não aceitou este login: ${errorMessage(err)}` };
    }
  }
  const otherAccount = changed.includes("BYD_USERNAME");
  if (otherAccount) forgetAccountData();
  checked?.keepSession();
  // Values that already apply are left alone, so signing in again never contacts BYD.
  const account = ["BYD_USERNAME", "BYD_PASSWORD"];
  const res = await applySettings(Object.fromEntries(Object.entries(changes).filter(([k, v]) => v === null || changed.includes(k) || account.includes(k))));
  if (!res.ok) return res;
  return { ok: true, accountChanged: otherAccount || changed.includes("BYD_PASSWORD") };
}

/**
 * Save settings and apply them now. Changes that need BYD are tested against it
 * first; if BYD refuses, the old values are put back and nothing changes.
 */
export async function applySettings(
  changes: Record<string, string | null>,
): Promise<{ ok: true; changed: string[]; relogin: boolean; vehicles?: number } | { ok: false; error: string }> {
  const before = pageValues();
  const changed = saveSettings(changes);
  const defs = SETTINGS.filter((s) => changed.includes(s.key));
  const relogin = defs.some((d) => d.relogin);
  const restart = defs.some((d) => d.restart);
  let vehicles: number | undefined;
  if (relogin) {
    resetByd();
    if (!isDemoMode()) {
      try {
        vehicles = (await listVehicles(true)).vehicles.length;
      } catch (err) {
        replacePageValues(before);
        resetByd();
        return { ok: false, error: `A BYD recusou o login: ${errorMessage(err)}` };
      }
    }
  }
  if (restart) restartCollector();
  if (changed.length) {
    const names = defs.filter((d) => d.kind !== "secret").map((d) => d.label);
    if (defs.some((d) => d.kind === "secret")) names.push("palavra-passe");
    record({ vin: null, source: "system", event: "settings", summary: `Definições alteradas: ${names.join(", ")}` });
  }
  return { ok: true, changed, relogin, vehicles };
}
