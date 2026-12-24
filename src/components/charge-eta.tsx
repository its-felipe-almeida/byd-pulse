"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import type { VehicleOverview } from "@/lib/byd/types";
import { STALE_MS, clock, estimateCharge, type ChargeEstimate } from "@/lib/charging/estimate";
import { batteryPower, bydMinutesLeft, chargeLimit, chargeStatus, num } from "@/lib/format";
import type { I18n } from "@/lib/i18n";
import type { HistoryReport } from "@/lib/history/types";
import { useI18n } from "./language";

export interface ChargeView {
  est: ChargeEstimate;
  readAt: number;
  now: number;
  powerKw: number | null;
}

function carTime(data: VehicleOverview): number {
  const raw = num(data.realtime?.time);
  return raw && raw > 0 ? (raw < 1e12 ? raw * 1000 : raw) : data.fetchedAt;
}

/**
 * The estimate for the charge in progress, or null when the car is not charging. It is redone when a reading
 * arrives by itself; the clock below only ages what is on screen (day names, old readings) and asks for nothing.
 */
export function useChargeView(data: VehicleOverview | null, report: HistoryReport | null): ChargeView | null {
  const charging = !!data && chargeStatus(data.realtime, data.charging) === "charging";
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!charging) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [charging]);

  const base = useMemo(() => {
    if (!charging || !data) return null;
    const { realtime: rt, charging: ch } = data;
    const pos = { negativeIsNull: true };
    const readAt = carTime(data);
    const powerKw = batteryPower(rt, ch);
    const est = estimateCharge({
      soc: num(rt?.elecPercent, pos) ?? num(ch?.soc, pos),
      readAt,
      powerKw,
      capacityKwh: report?.capacityKwh ?? null,
      capacityKnown: !!report && report.capacitySource !== "default",
      bydMinutes: bydMinutesLeft(rt, ch),
      limitSoc: chargeLimit(rt, ch),
      series: report?.socSeries ?? [],
    });
    return { est, readAt, powerKw };
  }, [charging, data, report]);

  return base && now !== null ? { ...base, now } : null;
}

/** When the charge is expected to end, for the headline ("até às 23:40", "until tomorrow 02:10"); null when unknown or already past. */
export function doneClock(v: ChargeView | null, { t, lang }: I18n): string | null {
  if (!v || v.est.kind !== "ok" || v.now - v.readAt > STALE_MS) return null;
  const at = v.est.targets[v.est.targets.length - 1].at;
  if (at === null || at <= v.now) return null;
  const c = clock(at, v.now, lang);
  return c.day ? t(`until ${c.day} ${c.time}`, `até ${c.day} ${c.time}`) : t(`until ${c.time}`, `até às ${c.time}`);
}

/** "80 % às 18:25 · 100 % às 23:20", under the headline while the car charges. */
export function ChargeEta({ view, delay }: { view: ChargeView | null; delay: number }) {
  const loc = useI18n();
  const { fmt, t } = loc;
  if (!view) return null;
  const { est, now, readAt, powerKw } = view;
  const style = { "--d": `${delay}s` } as CSSProperties;
  const read = loc.time(readAt);
  if (est.kind === "none")
    return (
      <p className="eta-note a-rise" style={style} data-testid="charge-eta">
        {est.reason === "no-power"
          ? t("The car says it is charging, but with no power. No expected time for now.", "O carro diz que está a carregar, mas sem potência. Sem hora prevista por agora.")
          : t("There aren't enough readings yet to predict the time of 80% and 100%.", "Ainda não há leituras suficientes para prever a hora dos 80% e dos 100%.")}
      </p>
    );
  const stale = now - readAt > STALE_MS;
  const why = est.rough
    ? t("The pace is changing, so the time may still change a lot.", "O ritmo está a variar, a hora ainda pode mudar bastante.")
    : est.fast
      ? t("In fast charging, the last part depends on the charger and the temperature.", "Em carga rápida, a parte final depende do posto e da temperatura.")
      : null;
  return (
    <section className="eta a-rise" style={style} aria-label={t("Estimated charging time", "Hora estimada da carga")} data-testid="charge-eta">
      <dl>
        {est.targets.map((goal) => {
          const c = goal.at === null ? null : clock(goal.at, now, loc.lang);
          const past = goal.at !== null && goal.at <= now;
          return (
            <div key={goal.soc}>
              <dt>
                {fmt(goal.soc, "", 0)}%{est.limited && goal.soc !== 80 ? t(" (limit)", " (limite)") : ""}
              </dt>
              <dd className="tabular">
                {c === null ? t("Reached", "Atingido") : past ? t("Almost there", "A chegar") : `≈ ${c.time}`}
                {c?.day && !past ? <small>{c.day}</small> : null}
              </dd>
            </div>
          );
        })}
      </dl>
      <p>
        {stale ? t(`Old estimate: the last reading is from ${read}.`, `Estimativa antiga: a última leitura é das ${read}.`) : powerKw !== null
            ? t(`Estimate at ${fmt(powerKw, "kW")}, from the reading at ${read}.`, `Estimativa a ${fmt(powerKw, "kW")}, com a leitura das ${read}.`)
            : t(`Estimate from the reading at ${read}.`, `Estimativa, com a leitura das ${read}.`)}
        {why && !stale ? ` ${why}` : null}
      </p>
    </section>
  );
}
