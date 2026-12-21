import "server-only";
import { isDemoMode } from "@/lib/byd/config";
import { errorMessage, listVehicles, resetByd } from "@/lib/byd/service";
import { restartCollector } from "@/lib/history/collector";
import { record } from "@/lib/live/bus";
import { SETTINGS } from "./schema";
import { pageValues, replacePageValues, saveSettings } from "./store";

/**
 * Save settings and apply them now. Account changes are tested against BYD
 * first; if BYD refuses, the old values are put back and nothing changes.
 */
export async function applySettings(
  changes: Record<string, string | null>,
  opts: { mustLogin?: boolean } = {},
): Promise<{ ok: true; changed: string[]; relogin: boolean; vehicles?: number } | { ok: false; error: string }> {
  const before = pageValues();
  const changed = saveSettings(changes);
  const defs = SETTINGS.filter((s) => changed.includes(s.key));
  const relogin = defs.some((d) => d.relogin);
  const restart = defs.some((d) => d.restart);
  let vehicles: number | undefined;
  if (opts.mustLogin && relogin && isDemoMode()) {
    // Demo mode never talks to BYD, so it cannot vouch for a login.
    replacePageValues(before);
    resetByd();
    return { ok: false, error: "O modo de demonstração está ligado (BYD_DEMO no .env.local), por isso não é possível confirmar o login na BYD" };
  }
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
