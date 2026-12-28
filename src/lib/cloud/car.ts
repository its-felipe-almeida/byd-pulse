import "server-only";
import { loginBlockedUntil } from "@/lib/byd/client";
import { errorMessage, getClient, getOverview, savedVehicles } from "@/lib/byd/service";
import type { VehicleOverview } from "@/lib/byd/types";
import { ACTIVE_POLL_MS, collectionPaused, parkFixes, pollMinutes, pollOnce, shouldCollect, withPushes } from "@/lib/history/collector";
import { historyFile } from "@/lib/history/store";
import { eventsFile, record } from "@/lib/live/bus";
import { travelMode } from "@/lib/settings/store";
import { isAdmin, registry, type UserId } from "@/lib/users/registry";
import { rowKey } from "./format.mjs";
import { alone, cloudKeys, db, flush, pullDocs, pullLines } from "./mirror";
import { isDue } from "./pace";
import { cronState, saveCronState, saveStatus, savedStatus } from "./status";
import { pair } from "@/lib/i18n/lang";
import { Failure, wrap } from "@/lib/i18n/message";

/** The newest readings, to compare the next one with. */
const latest = (uid: UserId) => Promise.all((savedVehicles(uid) ?? []).map((v) => pullLines(historyFile(uid, String(v.vin)), false)));

/** Refresh, in the cloud: the person's turn, MQTT open only meanwhile, everything saved before the next one. */
export async function readCar(uid: UserId, vin: string, force: boolean): Promise<VehicleOverview & { cached: boolean }> {
  const asked = Date.now();
  const turn = await alone(uid, 45_000, async () => {
    // Another tab or phone may have just read it while this one waited.
    const now = await getOverviewIfNewer(uid, vin, force ? asked : 0);
    if (now) return now;
    await latest(uid);
    return (await withPushes(uid, () => getOverview(uid, vin, true))).value;
  });
  if (!turn) throw new Failure(pair("The dashboard is already reading the car. Try again in a minute", "O painel já está a ler o carro. Tenta de novo daqui a um minuto"));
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

/** Vercel stops a request at 300 s and one car can take 100. */
const LAST_START_MS = 170_000;
const PRUNE_MS = 24 * 3600_000;
const KEEP_EVENTS = 20_000;

/** One call of the cron job: read the cars whose time has come. */
export async function runDue(): Promise<void> {
  const started = Date.now();
  await pullDocs();
  const cron = cronState();
  const people = registry().users.filter((u) => shouldCollect(u.id) && !travelMode(u.id) && pollMinutes(u.id) > 0);
  const prune = started - (cron.prunedAt ?? 0) > PRUNE_MS;
  saveCronState({ at: started, prunedAt: prune ? started : (cron.prunedAt ?? 0) });
  await flush();
  // Read every saved login pause first: a 1033 of one person holds the logins of all.
  for (const u of people) loginBlockedUntil(getClient(u.id).config);
  // One call may not get to everybody: the administrator first, then whoever has waited longest.
  const waiting = people
    .map((u) => ({ id: u.id, first: isAdmin(u), nextAt: savedStatus(u.id).nextAt }))
    .filter((u) => isDue(u.nextAt, Date.now()))
    .sort((a, b) => Number(b.first) - Number(a.first) || a.nextAt - b.nextAt);
  for (const u of waiting) {
    if (Date.now() - started > LAST_START_MS) break; // the next call goes on
    try {
      await alone(u.id, 0, () => check(u.id));
      await flush();
    } catch (err) {
      console.error("[byd-pulse] reading:", errorMessage(err).en);
    }
  }
  if (prune) for (const u of registry().users) await db().rpc("pulse_prune", { p_key: rowKey(cloudKeys(), relative(eventsFile(u.id))), p_keep: KEEP_EVENTS });
}

const relative = (file: string) => file.slice(file.indexOf("/users/") + 1);

/** The same rules as the collector on a computer: every pollMinutes, or 5 min while charging or driving. */
async function check(uid: UserId): Promise<void> {
  const before = savedStatus(uid);
  if (!isDue(before.nextAt, Date.now())) return; // somebody else just did it
  if (travelMode(uid)) return; // turned on since this call started
  if (collectionPaused(uid)) {
    const lastError = pair("Recording paused: BYD refused the last login. Open the dashboard or press Refresh to try again.", "Recolha em pausa: a BYD recusou o último login. Abre o painel ou carrega em Atualizar para tentar de novo.");
    if (JSON.stringify(before.lastError) !== JSON.stringify(lastError)) saveStatus(uid, { lastError });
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
    record(uid, { vin: null, source: "poll", event: "poll-error", summary: wrap(lastError, (m) => pair(`Checking the car failed: ${m.en}`, `Falha na consulta ao carro: ${m.pt}`)), level: "error" });
    saveStatus(uid, { lastError });
  }
  saveStatus(uid, { nextAt: started + (active ? ACTIVE_POLL_MS : pollMinutes(uid) * 60_000), parkFix: Object.fromEntries(parkFixes(uid)) });
}
