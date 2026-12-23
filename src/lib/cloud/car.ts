import "server-only";
import { autoLoginAllowed, loginBlockedUntil } from "@/lib/byd/client";
import { isDemoMode } from "@/lib/byd/config";
import { errorMessage, getClient, getOverview, savedVehicles } from "@/lib/byd/service";
import type { VehicleOverview } from "@/lib/byd/types";
import { ACTIVE_POLL_MS, parkFixes, pollMinutes, pollOnce, shouldCollect, withPushes } from "@/lib/history/collector";
import { historyFile } from "@/lib/history/store";
import { eventsFile, record } from "@/lib/live/bus";
import { registry, type UserId } from "@/lib/users/registry";
import { rowKey } from "./format.mjs";
import { alone, cloudKeys, db, flush, pullDocs, pullLines } from "./mirror";
import { cronState, saveCronState, saveStatus, savedStatus } from "./status";

/** The newest readings, to compare the next one with. */
const latest = (uid: UserId) => Promise.all((savedVehicles(uid) ?? []).map((v) => pullLines(historyFile(uid, String(v.vin)), false)));

/** Atualizar, in the cloud: the person's turn, MQTT open only meanwhile, everything saved before the next one. */
export async function readCar(uid: UserId, vin: string, force: boolean): Promise<VehicleOverview & { cached: boolean }> {
  if (isDemoMode(uid)) return getOverview(uid, vin, force);
  const asked = Date.now();
  const turn = await alone(uid, 45_000, async () => {
    // Another tab or phone may have just read it while this one waited.
    const now = await getOverviewIfNewer(uid, vin, force ? asked : 0);
    if (now) return now;
    await latest(uid);
    return (await withPushes(uid, () => getOverview(uid, vin, true))).value;
  });
  if (!turn) throw new Error("O painel já está a ler o carro. Tenta de novo daqui a um minuto");
  return turn.value;
}

async function getOverviewIfNewer(uid: UserId, vin: string, since: number) {
  const { peekOverview } = await import("@/lib/byd/service");
  const hit = peekOverview(uid, vin);
  if (!hit || hit.saved) return null;
  const { numSetting } = await import("@/lib/settings/store");
  const at = hit.readAt ?? 0;
  return since ? (at >= since ? hit : null) : Date.now() - at < numSetting(uid, "BYD_CACHE_SECONDS", 300) * 1000 ? hit : null;
}

/** The cron job is never exactly on time: a reading due within this long is made now. */
const EARLY_MS = 90_000;
/** Vercel stops a request at 300 s and one car can take 100. */
const LAST_START_MS = 170_000;
const PRUNE_MS = 24 * 3600_000;
const KEEP_EVENTS = 20_000;

/** One call of the cron job: read the cars whose time has come. */
export async function runDue(): Promise<void> {
  const started = Date.now();
  await pullDocs();
  const cron = cronState();
  const people = registry().users.filter((u) => shouldCollect(u.id) && pollMinutes(u.id) > 0);
  const prune = started - (cron.prunedAt ?? 0) > PRUNE_MS;
  saveCronState({ at: started, prunedAt: prune ? started : (cron.prunedAt ?? 0) });
  await flush();
  // Read every saved login pause first: a 1033 of one person holds the logins of all.
  for (const u of people) loginBlockedUntil(getClient(u.id).config);
  const due = () => people.filter((u) => savedStatus(u.id).nextAt - EARLY_MS <= Date.now());
  for (const u of due()) {
    if (Date.now() - started > LAST_START_MS) break; // the next call goes on
    try {
      await alone(u.id, 0, () => check(u.id));
      await flush();
    } catch (err) {
      console.error("[byd-pulse] consulta:", errorMessage(err));
    }
  }
  if (prune) for (const u of registry().users) await db().rpc("pulse_prune", { p_key: rowKey(cloudKeys(), relative(eventsFile(u.id))), p_keep: KEEP_EVENTS });
}

const relative = (file: string) => file.slice(file.indexOf("/users/") + 1);

/** The same rules as the collector on a computer: every pollMinutes, or 5 min while charging or driving. */
async function check(uid: UserId): Promise<void> {
  const before = savedStatus(uid);
  if (before.nextAt - EARLY_MS > Date.now()) return; // somebody else just did it
  const client = getClient(uid);
  if (!client.hasSession() && !autoLoginAllowed(client.config)) {
    const lastError = "Recolha em pausa: a BYD recusou o último login. Abre o painel ou carrega em Atualizar para tentar de novo.";
    if (before.lastError !== lastError) saveStatus(uid, { lastError });
    return;
  }
  const started = Date.now();
  await latest(uid);
  let active = false;
  try {
    const res = await withPushes(uid, () => pollOnce(uid));
    active = res.value.active;
    saveStatus(uid, { lastPoll: Date.now(), lastError: res.error, mqtt: res.mqtt });
  } catch (err) {
    const lastError = errorMessage(err);
    record(uid, { vin: null, source: "poll", event: "poll-error", summary: `Falha na consulta ao carro: ${lastError}`, level: "error" });
    saveStatus(uid, { lastError });
  }
  saveStatus(uid, { nextAt: started + (active ? ACTIVE_POLL_MS : pollMinutes(uid) * 60_000), parkFix: Object.fromEntries(parkFixes(uid)) });
}
