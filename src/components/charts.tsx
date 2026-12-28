"use client";

import { useEffect, useId, useRef, useState, type PointerEvent, type RefObject } from "react";
import type { PeriodStats } from "@/lib/history/types";
import { useI18n } from "./language";

const SERIES = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)"];

// ------------------------------------------------------- energy distribution bar

export function DistributionBar({ parts }: { parts: { label: string; value: number }[] }) {
  const { fmt, t } = useI18n();
  const [hover, setHover] = useState<number | null>(null);
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (!total) return <p className="text-sm text-ink-2">{t("No distribution data.", "Sem dados de distribuição.")}</p>;
  return (
    <div>
      <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label={t("Where the energy was used", "Distribuição do consumo de energia")}>
        {parts.map((p, i) =>
          p.value > 0 ? (
            <div
              key={p.label}
              className="h-full transition-opacity first:rounded-l-full last:rounded-r-full"
              style={{ width: `${(p.value / total) * 100}%`, background: SERIES[i], opacity: hover === null || hover === i ? 1 : 0.35 }}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              title={`${p.label}: ${fmt((p.value / total) * 100, "%")}`}
            />
          ) : null,
        )}
      </div>
      <ul className="mt-4 space-y-1">
        {parts.map((p, i) => (
          <li
            key={p.label}
            className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm transition ${hover === i ? "bg-surface-2" : ""}`}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          >
            <span className="flex items-center gap-2.5 text-ink-2">
              <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: SERIES[i] }} />
              {p.label}
            </span>
            <span className="tabular font-medium text-ink">{fmt((p.value / total) * 100, "%")}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Measures the chart container so one SVG unit is one CSS pixel and text never scales. */
function useWidth(fallback: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/**
 * Shows the details of what is under the mouse or the finger, wherever it moves over the chart. `find` gets how far
 * across it is, in the chart's own units. A lifted finger leaves the details open; touching anywhere else closes them.
 * Up and down still scrolls the page.
 */
function usePick(box: RefObject<HTMLDivElement | null>, width: number, find: (x: number) => number | null) {
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => {
    if (picked === null) return;
    const close = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setPicked(null);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [box, picked]);
  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setPicked(find(((e.clientX - r.left) / r.width) * width));
  };
  const on = {
    className: "w-full touch-pan-y select-none",
    onPointerDown: pick,
    onPointerMove: pick,
    onPointerLeave: (e: PointerEvent) => {
      if (e.pointerType === "mouse") setPicked(null);
    },
    onPointerCancel: () => setPicked(null),
  };
  return [picked, on] as const;
}

// ------------------------------------------------------------- daily bar chart

export type DailyMetric = "km" | "kwhUsed";

export function DailyChart({ days, keys, metric, currency }: { days: PeriodStats[]; keys: string[]; metric: DailyMetric; currency: string }) {
  const { date, fmt, money, t } = useI18n();
  const [box, W] = useWidth(720);
  const byKey = new Map(days.map((d) => [d.key, d]));
  const list: { key: string; label: string; long: string; d: PeriodStats | null }[] = [];
  for (const key of keys) {
    const [yy, mm, dd] = key.split("-").map(Number);
    const dt = new Date(Date.UTC(yy, mm - 1, dd));
    list.push({
      key,
      label: keys.length <= 7 ? date(dt, { weekday: "short", timeZone: "UTC" }).replace(".", "") : `${dd}/${mm}`,
      long: date(dt, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }),
      d: byKey.get(key) ?? null,
    });
  }
  const val = (d: PeriodStats | null) => (d ? d[metric] : 0);
  const unit = metric === "km" ? "km" : "kWh";
  const active = list.filter((x) => val(x.d) > 0);
  const avg = active.length ? active.reduce((s, x) => s + val(x.d), 0) / active.length : null;
  const max = Math.max(metric === "km" ? 10 : 2, ...list.map((x) => val(x.d))) * 1.12;
  const H = 220;
  const pad = { l: 36, r: 8, t: 12, b: 26 };
  const step = (W - pad.l - pad.r) / list.length;
  const [picked, on] = usePick(box, W, (x) => (x < pad.l || x > W - pad.r ? null : Math.min(list.length - 1, Math.floor((x - pad.l) / step))));
  // A shorter period may no longer have the bar that was open.
  const hover = picked !== null && picked < list.length ? picked : null;
  const bw = Math.max(4, step * 0.6);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const rough = max / 4;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const tickStep = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= rough) ?? rough;
  const ticks: number[] = [];
  for (let v = 0; v <= max; v += tickStep) ticks.push(v);
  const h = hover !== null ? list[hover] : null;
  const labelEvery = list.length <= 7 ? 1 : W < 480 ? 10 : 5;
  return (
    <div className="relative" ref={box}>
      <svg {...on} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={metric === "km" ? t("Kilometres driven per day", "Quilómetros percorridos por dia") : t("Energy used per day", "Energia gasta por dia")}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="var(--grid)" strokeDasharray={v === 0 ? undefined : "2 4"} />
            <text x={pad.l - 8} y={y(v)} dy="0.32em" textAnchor="end" fontSize={10.5} fill="var(--text-secondary)" className="tabular">
              {fmt(v, "", v % 1 ? 1 : 0)}
            </text>
          </g>
        ))}
        <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke="var(--axis)" />
        {list.map((x, i) => {
          const v = val(x.d);
          if (!v) return null;
          const top = y(v);
          const hh = y(0) - top;
          const bx = pad.l + step * i + (step - bw) / 2;
          const rr = Math.min(4, hh / 2, bw / 2);
          return (
            <path
              key={x.key}
              d={`M${bx},${y(0)} V${top + rr} Q${bx},${top} ${bx + rr},${top} H${bx + bw - rr} Q${bx + bw},${top} ${bx + bw},${top + rr} V${y(0)} Z`}
              fill="var(--series-1)"
              opacity={hover === null || hover === i ? 1 : 0.4}
              style={{ transition: "opacity .15s" }}
            />
          );
        })}
        {avg !== null ? (
          <g>
            <line x1={pad.l} x2={W - pad.r} y1={y(avg)} y2={y(avg)} stroke="var(--text-secondary)" strokeDasharray="5 4" strokeWidth={1.25} />
            <text stroke="var(--page)" strokeWidth={3} paintOrder="stroke" x={W - pad.r} y={y(avg) - 6} textAnchor="end" fontSize={10.5} fill="var(--text-secondary)" className="tabular">
              {t(`average ${fmt(avg, unit)}`, `média ${fmt(avg, unit)}`)}
            </text>
          </g>
        ) : null}
        {list.map((x, i) =>
          i % labelEvery === labelEvery - 1 || i === list.length - 1 ? (
            <text key={x.key} x={i === list.length - 1 ? W - pad.r : pad.l + step * i + step / 2} y={H - 8} textAnchor={i === list.length - 1 ? "end" : "middle"} fontSize={10.5} fill="var(--text-secondary)" className="tabular">
              {x.label}
            </text>
          ) : null,
        )}
      </svg>
      {h && hover !== null ? (
        <Tooltip leftPct={((pad.l + step * hover + step / 2) / W) * 100}>
          <div className="mb-1 font-medium first-letter:uppercase">{h.long}</div>
          <TipRow label={t("Distance", "Distância")} value={fmt(h.d?.km ?? 0, "km")} strong={metric === "km"} />
          <TipRow label={t("Energy used", "Energia gasta")} value={fmt(h.d?.kwhUsed ?? 0, "kWh")} strong={metric === "kwhUsed"} />
          {h.d?.kwhCharged ? <TipRow label={t("Charged", "Carregado")} value={fmt(h.d.kwhCharged, "kWh")} /> : null}
          {h.d?.trips ? <TipRow label={t("Trips", "Viagens")} value={String(h.d.trips)} /> : null}
          {/* The day's trips, each at its own price or the default; left out when no price is known. */}
          {h.d?.cost != null ? (
            <TipRow label={t("Cost", "Custo")} value={money(h.d.cost, currency)} />
          ) : null}
        </Tooltip>
      ) : null}
    </div>
  );
}

function Tooltip({ leftPct, children }: { leftPct: number; children: React.ReactNode }) {
  return (
    <div
      className="pointer-events-none absolute -top-2 z-10 w-max min-w-44 pop rounded-xl border border-line-strong px-3 py-2.5 text-xs shadow-pop"
      style={{ left: `clamp(6rem, ${leftPct}%, 100% - 6rem)`, transform: "translate(-50%, -100%)" }}
    >
      {children}
    </div>
  );
}

function TipRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-4 py-0.5">
      <span className="text-ink-2">{label}</span>
      <span className={`tabular ${strong ? "font-semibold text-ink" : "text-ink"}`}>{value}</span>
    </div>
  );
}

// ----------------------------------------------------------- battery level line

export function SocChart({ series }: { series: { t: number; soc: number }[] }) {
  const loc = useI18n();
  const { t } = loc;
  const gid = useId();
  const [box, W] = useWidth(1160);
  const pad = { l: 36, r: 8, t: 12, b: 26 };
  const t0 = series[0]?.t ?? 0;
  const t1 = series[series.length - 1]?.t ?? 0;
  const [hover, on] = usePick(box, W, (sx) => {
    const t = t0 + ((sx - pad.l) / (W - pad.l - pad.r)) * (t1 - t0);
    let best = 0;
    for (let i = 1; i < series.length; i++) if (Math.abs(series[i].t - t) < Math.abs(series[best].t - t)) best = i;
    return best;
  });
  if (series.length < 2) return <p className="py-8 text-center text-sm text-ink-2">{t("There aren't enough readings yet.", "Ainda não há leituras suficientes.")}</p>;
  const H = 220;
  const x = (t: number) => pad.l + ((t - t0) / Math.max(1, t1 - t0)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / 100);
  const line = series.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.soc).toFixed(1)}`).join(" ");
  const area = `${line} L${x(t1).toFixed(1)},${y(0)} L${x(t0).toFixed(1)},${y(0)} Z`;
  const dayTicks: number[] = [];
  const d = new Date(t0);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 1);
  while (d.getTime() <= t1) {
    dayTicks.push(d.getTime());
    d.setDate(d.getDate() + 1);
  }
  const every = Math.ceil(dayTicks.length / Math.max(3, Math.floor(W / 110)));
  const hp = hover !== null ? (series[hover] ?? null) : null;
  return (
    <div className="relative" ref={box}>
      <svg {...on} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t("Battery level over the last 14 days", "Nível da bateria nos últimos 14 dias")}>
        <defs>
          <linearGradient id={`a${gid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--series-3)" stopOpacity="0.28" />
            <stop offset="1" stopColor="var(--series-3)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 25, 50, 75, 100].map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke={v === 0 ? "var(--axis)" : "var(--grid)"} strokeDasharray={v === 0 ? undefined : "2 4"} />
            <text x={pad.l - 8} y={y(v)} dy="0.32em" textAnchor="end" fontSize={10.5} fill="var(--text-secondary)" className="tabular">
              {v}%
            </text>
          </g>
        ))}
        {dayTicks.map((t, i) =>
          i % every === 0 ? (
            <text key={t} x={x(t)} y={H - 8} textAnchor="middle" fontSize={10.5} fill="var(--text-secondary)" className="tabular">
              {new Date(t).getDate()}/{new Date(t).getMonth() + 1}
            </text>
          ) : null,
        )}
        <path d={area} fill={`url(#a${gid})`} />
        <path d={line} fill="none" stroke="var(--series-3)" strokeWidth={2} strokeLinejoin="round" />
        {hp ? (
          <g>
            <line x1={x(hp.t)} x2={x(hp.t)} y1={pad.t} y2={y(0)} stroke="var(--axis)" />
            <circle cx={x(hp.t)} cy={y(hp.soc)} r={4.5} fill="var(--series-3)" stroke="var(--surface-1)" strokeWidth={2} />
          </g>
        ) : null}
      </svg>
      {hp ? (
        <Tooltip leftPct={(x(hp.t) / W) * 100}>
          <div className="mb-0.5 text-ink-2">
            {new Date(hp.t).toLocaleString(loc.locale, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
          </div>
          <div className="tabular text-sm font-semibold">{hp.soc}%</div>
        </Tooltip>
      ) : null}
    </div>
  );
}
