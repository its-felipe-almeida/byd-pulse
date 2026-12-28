"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import type { ChargeSession, HistoryReport, Trip } from "@/lib/history/types";
import { IconBolt, IconRoute } from "./icons";
import { useI18n } from "./language";

const d = (s: number) => ({ "--d": `${s}s` }) as CSSProperties;

/** The part of the history report that the curve shows. */
type CurveData = Pick<HistoryReport, "socSeries"> & { charges: Pick<ChargeSession, "start" | "end" | "socStart" | "socEnd">[]; trips: Pick<Trip, "start" | "end" | "km">[] };

const DAY = 24 * 3600_000;
const TICKS = 6;

/** Size of an element that may only appear later, through a callback ref. */
function useSize() {
  const [size, set] = useState({ w: 0, h: 0 });
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => set({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** Smooth path through the points that never overshoots them (monotone cubic). */
function smooth(p: { x: number; y: number }[]): string {
  const n = p.length;
  const slope = p.slice(1).map((q, i) => (q.y - p[i].y) / (q.x - p[i].x || 1));
  const m = p.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    const [a, b] = [slope[i - 1], slope[i]];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  let out = `M${p[0].x.toFixed(1)} ${p[0].y.toFixed(1)}`;
  for (let i = 1; i < n; i++) {
    const h = (p[i].x - p[i - 1].x) / 3;
    out += `C${(p[i - 1].x + h).toFixed(1)} ${(p[i - 1].y + m[i - 1] * h).toFixed(1)} ${(p[i].x - h).toFixed(1)} ${(p[i].y - m[i] * h).toFixed(1)} ${p[i].x.toFixed(1)} ${p[i].y.toFixed(1)}`;
  }
  return out;
}

/**
 * Battery level over the last five days, or over everything recorded while that is less.
 * Six ticks share the width: level on top, the curve, then the day or the time. `short` keeps the phone's day names.
 */
export function BatteryCurve({ report, soc, readAt, short = false }: { report: CurveData | null; soc: number | null; readAt: number | null; short?: boolean }) {
  const loc = useI18n();
  const { fmt, t } = loc;
  const id = useId();
  const [box, { w, h }] = useSize();
  /** The reading under the mouse or finger, by its time. */
  const [picked, setPicked] = useState<number | null>(null);
  const view = useMemo(() => {
    const all = report?.socSeries ?? [];
    const last = all[all.length - 1];
    const pts = soc !== null && readAt !== null && (!last || readAt > last.t) ? [...all, { t: readAt, soc }] : all;
    if (pts.length < 2) return null;
    const end = pts[pts.length - 1].t;
    const start = Math.max(pts[0].t, end - (TICKS - 1) * DAY);
    const step = (end - start) / (TICKS - 1);
    if (step <= 0) return null;
    const at = (t: number) => pts.findLast((p) => p.t <= t)?.soc ?? pts[0].soc;
    const ticks = Array.from({ length: TICKS }, (_, i) => {
      const t = i === TICKS - 1 ? end : start + i * step;
      const busy = <T extends { start: number; end: number }>(list: T[]) => list.some((x) => x.end > t - step && x.start <= t);
      return { t, soc: at(t), charged: busy(report?.charges ?? []), drove: busy(report?.trips ?? []) };
    });
    // At most 120 points: the last reading of each slice of time.
    const slices = new Map<number, { t: number; soc: number }>();
    for (const p of pts) if (p.t > start) slices.set(Math.floor(((p.t - start) / (end - start)) * 120), p);
    return { start, end, step, ticks, line: [{ t: start, soc: at(start) }, ...slices.values()] };
  }, [report, soc, readAt]);

  // A finger leaves the details open when lifted; touching anywhere else closes them.
  const wave = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (picked === null) return;
    const close = (e: Event) => {
      if (!wave.current?.contains(e.target as Node)) setPicked(null);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [picked]);

  if (!view)
    return (
      <div className="forecast">
        <p className="lcard px-5 py-4 text-sm">{report ? t("The battery chart appears after a few readings of the car.", "O gráfico da bateria aparece depois de algumas leituras do carro.") : t("Loading the battery history…", "A carregar o histórico da bateria…")}</p>
      </div>
    );

  const levels = view.line.map((p) => p.soc);
  const mid = (Math.max(...levels) + Math.min(...levels)) / 2;
  const span = Math.max(30, Math.max(...levels) - Math.min(...levels));
  const x = (t: number) => ((t - view.start) / (view.end - view.start)) * w;
  const y = (v: number) => h * (0.32 - ((v - mid) / span) * 0.46);
  const line = w ? smooth(view.line.map((p) => ({ x: x(p.t), y: y(p.soc) }))) : "";
  // The "short" weekday is still the whole word in pt-PT ("segunda"), too wide for six labels on a phone.
  const weekday = (t: number, long: boolean) => {
    const name = loc.date(t, { weekday: "long" }).replace("-feira", "");
    return long ? name : name.slice(0, 3);
  };
  const label = (t: number, long: boolean) =>
    view.step >= DAY * 0.99
      ? weekday(t, long)
      : view.end - view.start > DAY
        ? `${weekday(t, long)} ${new Date(t).getHours()}h`
        : loc.time(t);

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const t = view.start + ((e.clientX - e.currentTarget.getBoundingClientRect().left) / w) * (view.end - view.start);
    setPicked(view.line.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a)).t);
  };
  const point = view.line.find((p) => p.t === picked) ?? null;
  const during = <T extends { start: number; end: number }>(list: T[] | undefined) => (point ? list?.find((x) => x.start <= point.t && x.end >= point.t) : undefined);
  const charge = during(report?.charges);
  const trip = during(report?.trips);

  return (
    <section className="forecast" aria-label={t("Battery over time", "Bateria ao longo do tempo")}>
      <ol className="temps">
        {view.ticks.map((k, i) => (
          <li key={i} className="tabular a-rise" style={d(0.2 + i * 0.07)}>
            {fmt(k.soc, "", 0)}%
            {k.charged ? <IconBolt aria-hidden={false} aria-label={t("Charged", "Carregou")} /> : k.drove ? <IconRoute aria-hidden={false} aria-label={t("Trip", "Viagem")} /> : null}
          </li>
        ))}
      </ol>
      <div
        ref={wave}
        className="wave"
        onPointerDown={pick}
        onPointerMove={pick}
        onPointerLeave={(e) => e.pointerType === "mouse" && setPicked(null)}
        onPointerCancel={() => setPicked(null)}
      >
        <div ref={box} className="h-full">
          {w ? (
            <svg width={w} height={h} className="block overflow-visible" role="img" aria-label={t(`Battery: ${view.ticks.map((k) => `${label(k.t, true)} ${fmt(k.soc, "%", 0)}`).join(", ")}`, `Bateria: ${view.ticks.map((k) => `${label(k.t, true)} ${fmt(k.soc, "%", 0)}`).join(", ")}`)}>
              <defs>
                <linearGradient id={`${id}g`} gradientUnits="userSpaceOnUse" x1="0" x2={w} y1="0" y2="0">
                  <stop stopColor="var(--curve)" stopOpacity="0.55" />
                  <stop offset="0.5" stopColor="var(--curve)" stopOpacity="0.85" />
                  <stop offset="1" stopColor="var(--curve)" />
                </linearGradient>
                <linearGradient id={`${id}f`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2={h}>
                  <stop stopColor="var(--curve)" stopOpacity="0.3" />
                  <stop offset="1" stopColor="var(--curve)" stopOpacity="0" />
                </linearGradient>
                <clipPath id={`${id}c`}>
                  <rect className="wfill" y={-20} width={w} height={h + 20} />
                </clipPath>
              </defs>
              <path d={`${line}V${h}H0Z`} fill={`url(#${id}f)`} clipPath={`url(#${id}c)`} />
              {[
                [6.2, 0.17],
                [4.6, 0.26],
                [3.4, 1],
              ].map(([width, opacity]) => (
                <path key={width} d={line} pathLength={1} className="wline" fill="none" stroke={`url(#${id}g)`} strokeWidth={width} strokeOpacity={opacity} strokeLinejoin="round" />
              ))}
              {point ? (
                <g>
                  <line x1={x(point.t)} x2={x(point.t)} y1={0} y2={h} stroke="var(--curve)" strokeOpacity={0.55} />
                  <circle cx={x(point.t)} cy={y(point.soc)} r={6} fill="var(--curve)" stroke="var(--page)" strokeWidth={2} />
                </g>
              ) : null}
            </svg>
          ) : null}
        </div>
        {point ? (
          <div className="wave-tip pop tabular" role="status" style={{ left: `clamp(var(--tip) / 2, ${x(point.t).toFixed(1)}px, 100% - var(--tip) / 2)` }}>
            <span className="block text-ink-2">
              {loc.date(point.t, { weekday: "long", day: "numeric", month: "short" }).replace("-feira", "").replace(".", "")}, {loc.time(point.t)}
            </span>
            <span className="block text-base font-semibold">{fmt(point.soc, "", 0)}%</span>
            {charge ? <span className="block">{t(`Charging: from ${fmt(charge.socStart, "", 0)}% to ${fmt(charge.socEnd, "", 0)}%`, `A carregar: de ${fmt(charge.socStart, "", 0)}% a ${fmt(charge.socEnd, "", 0)}%`)}</span> : trip ? <span className="block">{t(`On the road: ${fmt(trip.km, "km")}`, `Em viagem: ${fmt(trip.km, "km")}`)}</span> : null}
          </div>
        ) : null}
      </div>
      <ol className="days" aria-hidden>
        {view.ticks.map((k, i) => (
          <li key={i} className={`a-rise first-letter:uppercase ${i === TICKS - 1 ? "on" : ""}`} style={d(1 + i * 0.055)}>
            {short ? null : <span className="hidden desk:inline">{label(k.t, true)}</span>}
            <span className={short ? undefined : "desk:hidden"}>{label(k.t, false)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
