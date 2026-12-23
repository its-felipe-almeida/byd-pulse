"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import type { VehicleOverview } from "@/lib/byd/types";
import { STALE_MS, clock, estimateCharge, type ChargeEstimate } from "@/lib/charging/estimate";
import { batteryPower, bydMinutesLeft, chargeLimit, chargeStatus, fmt, num } from "@/lib/format";
import type { HistoryReport } from "@/lib/history/types";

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

/** When the charge is expected to end, for the headline ("às 23:40", "amanhã 02:10"); null when unknown or already past. */
export function doneClock(v: ChargeView | null): string | null {
  if (!v || v.est.kind !== "ok" || v.now - v.readAt > STALE_MS) return null;
  const at = v.est.targets[v.est.targets.length - 1].at;
  if (at === null || at <= v.now) return null;
  const c = clock(at, v.now);
  return c.day ? `${c.day} ${c.time}` : `às ${c.time}`;
}

/** "80 % às 18:25 · 100 % às 23:20", under the headline while the car charges. */
export function ChargeEta({ view, delay }: { view: ChargeView | null; delay: number }) {
  if (!view) return null;
  const { est, now, readAt, powerKw } = view;
  const style = { "--d": `${delay}s` } as CSSProperties;
  const read = hhmm(readAt);
  if (est.kind === "none")
    return (
      <p className="eta-note a-rise" style={style} data-testid="charge-eta">
        {est.reason === "no-power"
          ? "O carro diz que está a carregar, mas sem potência. Sem hora prevista por agora."
          : "Ainda não há leituras suficientes para prever a hora dos 80% e dos 100%."}
      </p>
    );
  const stale = now - readAt > STALE_MS;
  const why = est.rough
    ? "O ritmo está a variar, a hora ainda pode mudar bastante."
    : est.fast
      ? "Em carga rápida, a parte final depende do posto e da temperatura."
      : null;
  return (
    <section className="eta a-rise" style={style} aria-label="Hora estimada da carga" data-testid="charge-eta">
      <dl>
        {est.targets.map((t) => {
          const c = t.at === null ? null : clock(t.at, now);
          const past = t.at !== null && t.at <= now;
          return (
            <div key={t.soc}>
              <dt>
                {fmt(t.soc, "", 0)}%{est.limited && t.soc !== 80 ? " (limite)" : ""}
              </dt>
              <dd className="tabular">
                {c === null ? "Atingido" : past ? "A chegar" : `≈ ${c.time}`}
                {c?.day && !past ? <small>{c.day}</small> : null}
              </dd>
            </div>
          );
        })}
      </dl>
      <p>
        {stale ? `Estimativa antiga: a última leitura é das ${read}.` : `Estimativa${powerKw !== null ? ` a ${fmt(powerKw, "kW")}` : ""}, com a leitura das ${read}.`}
        {why && !stale ? ` ${why}` : null}
      </p>
    </section>
  );
}

const hhmm = (t: number) => new Date(t).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" });
