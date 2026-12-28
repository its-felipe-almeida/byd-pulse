import type { Json } from "@/lib/byd/types";
import { num } from "@/lib/format";
import type { NextReading } from "@/lib/history/types";
import type { I18n } from "@/lib/i18n";
import type { NextChip, Summary } from "../hero";
import { DOORS, isDoorState, isLockState, isWindowState, LOCKED, OPEN_DOOR, OPEN_WINDOW, SYSTEMS, WINDOWS } from "./codes";
import type { OverviewResponse } from "./requests";

/** Doors, tyres and systems in a few words for the first screen: what is fine, and what needs a look. */
export function summarize(rt: Json | null, { t }: I18n): Summary {
  const ok: string[] = [];
  const warnings: string[] = [];
  if (!rt) return { locked: null, ok, warnings };
  const locks = DOORS.map(([, , k]) => rt[k]).filter(isLockState);
  const locked = locks.length ? locks.every((l) => l === LOCKED) : null;
  if (locked === false) warnings.push(t("Unlocked", "Destrancado"));
  const doors = [...DOORS.map(([, k]) => rt[k]), rt.backCover ?? rt.trunkLid, rt.forehold].filter(isDoorState);
  const windows = WINDOWS.map(([, k]) => rt[k]).filter(isWindowState);
  const openings = [...doors, ...windows];
  const openDoors = doors.filter((v) => v === OPEN_DOOR).length;
  const openWindows = windows.filter((v) => v === OPEN_WINDOW).length;
  if (openDoors) warnings.push(openDoors === 1 ? t("1 door open", "1 porta aberta") : t(`${openDoors} doors open`, `${openDoors} portas abertas`));
  if (openWindows) warnings.push(openWindows === 1 ? t("1 window open", "1 vidro aberto") : t(`${openWindows} windows open`, `${openWindows} vidros abertos`));
  if (openings.length && !openDoors && !openWindows) ok.push(t("doors and windows closed", "portas e vidros fechados"));
  const tpms = num(rt.tirepressureSystem, { negativeIsNull: true });
  if (tpms !== null) (tpms > 0 ? warnings : ok).push(tpms > 0 ? t("Tyre alert", "Alerta nos pneus") : t("no tyre alerts", "pneus sem alertas"));
  const systems = SYSTEMS.filter(([, k]) => k !== "tirepressureSystem").map(([, k]) => num(rt[k], { negativeIsNull: true })).filter((v) => v !== null);
  const alerts = systems.filter((v) => v > 0).length;
  if (alerts) warnings.push(t(`${alerts} system ${alerts === 1 ? "alert" : "alerts"}`, `${alerts} ${alerts === 1 ? "alerta" : "alertas"} de sistema`));
  else if (systems.length) ok.push(t("no system alerts", "sistemas sem alertas"));
  if (ok.length) ok[0] = ok[0][0].toUpperCase() + ok[0].slice(1);
  return { locked, ok, warnings };
}

const clockFor = (loc: I18n) => (at: number, seconds = true): string => {
  const d = new Date(at);
  const clock = seconds ? loc.seconds(at) : loc.time(at);
  const today = new Date().toDateString() === d.toDateString();
  return today ? clock : `${loc.date(at, { day: "2-digit", month: "2-digit" })}, ${clock}`;
};

/**
 * When the dashboard last asked the car, and, if older, when the car itself produced the data.
 * A parked, sleeping car often answers with its last report, so the two can differ by minutes.
 */
export function readingTime(data: OverviewResponse, loc: I18n): string {
  const { t } = loc;
  const clockOf = clockFor(loc);
  const raw = Number(data.realtime?.time);
  const car0 = Number.isFinite(raw) && raw > 0 ? (raw < 1e12 ? raw * 1000 : raw) : null;
  const car = Math.max(car0 ?? 0, data.liveAt ?? 0) || null;
  const checked = data.saved ? null : (data.readAt ?? data.fetchedAt);
  if (!checked) return t(`Car data from ${clockOf(car ?? data.fetchedAt)}`, `Dados do carro das ${clockOf(car ?? data.fetchedAt)}`);
  if (car && checked - car > 90_000) return t(`Checked at ${clockOf(checked)} · car data from ${clockOf(car, false)}`, `Verificado às ${clockOf(checked)} · dados do carro das ${clockOf(car, false)}`);
  return t(`Last reading at ${clockOf(Math.max(checked, car ?? 0))}`, `Última leitura às ${clockOf(Math.max(checked, car ?? 0))}`);
}

/** The server stops counting a cron call as still reading after 3 minutes; the last look comes just after that. */
const READING_MS = 200_000;

/**
 * When the car is read by itself again. When that time passes the page looks at the server's copy a few times
 * (LOOK_AFTER_MS); if the reading still did not show up, it offers to look again (never at the car).
 */
export function nextReading(next: NextReading, now: number, loc: I18n): NextChip | null {
  const { t } = loc;
  const clockOf = clockFor(loc);
  if (!now) return null;
  if (next.state === "travel") return null; // the hero has its own notice
  if (next.state === "off") return { text: t("Automatic reading off", "Leitura automática desligada") };
  if (next.state === "paused") return { text: t("Automatic reading paused", "Leitura automática em pausa"), warning: true };
  if (next.state === "stopped" || next.at === null) return { text: t("Automatic reading stopped", "Leitura automática parada"), warning: true };
  if (next.at > now) return { text: t(`Next reading ≈ ${clockOf(next.at, false)}`, `Próxima leitura ≈ ${clockOf(next.at, false)}`) };
  if (now - next.at < READING_MS) return { text: t("Automatic reading in progress", "Leitura automática em curso") };
  return { text: t(`See the reading from ${clockOf(next.at, false)}`, `Ver a leitura das ${clockOf(next.at, false)}`), check: true };
}
