"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { PeriodStats } from "@/lib/history/types";
import { fmt } from "@/lib/format";

const SERIES = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)"];

// ------------------------------------------------------- energy distribution bar

export function DistributionBar({ parts }: { parts: { label: string; value: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (!total) return <p className="text-sm text-ink-2">Sem dados de distribuição.</p>;
  return (
    <div>
      <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label="Distribuição do consumo de energia">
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

// ------------------------------------------------------------------ battery ring

export function BatteryRing({ percent, charging, className = "h-44 w-44" }: { percent: number | null; charging: boolean; className?: string }) {
  const id = useId();
  const p = Math.max(0, Math.min(100, percent ?? 0));
  const r = 56;
  const c = 2 * Math.PI * r;
  const [from, to] = p <= 10 ? ["#ef5354", "#dc3c3d"] : p <= 20 ? ["#fbb315", "#f18a59"] : ["#34d399", "#10b981"];
  return (
    <div className={`relative shrink-0 ${className}`}>
      {charging ? <div className="absolute inset-3 animate-pulse rounded-full bg-good/10 blur-xl" aria-hidden /> : null}
      <svg viewBox="0 0 128 128" className="relative h-full w-full -rotate-90" role="img" aria-label={percent === null ? "Bateria desconhecida" : `Bateria a ${Math.round(p)} %`}>
        <defs>
          <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={from} />
            <stop offset="1" stopColor={to} />
          </linearGradient>
        </defs>
        <circle cx="64" cy="64" r={r} fill="none" stroke="var(--surface-3)" strokeWidth="9" />
        <circle
          cx="64"
          cy="64"
          r={r}
          fill="none"
          stroke={`url(#g${id})`}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={`${(p / 100) * c} ${c}`}
          style={{ transition: "stroke-dasharray 0.8s ease-out" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="tabular text-3xl font-semibold tracking-tight sm:text-4xl">
          {percent === null ? "—" : Math.round(p)}
          {percent === null ? null : <span className="text-lg text-ink-2 sm:text-xl">%</span>}
        </span>
        <span className={`mt-0.5 flex items-center gap-1 text-xs font-medium ${charging ? "text-good" : "text-ink-2"}`}>
          {charging ? (
            <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden>
              <path d="M13 2 4.5 13.5H12L11 22l8.5-11.5H12L13 2Z" fill="currentColor" />
            </svg>
          ) : null}
          {charging ? "A carregar" : "Bateria"}
        </span>
      </div>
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

// ------------------------------------------------------------- daily bar chart

export type DailyMetric = "km" | "kwhUsed";

export function DailyChart({ days, metric }: { days: PeriodStats[]; metric: DailyMetric }) {
  const [hover, setHover] = useState<number | null>(null);
  const [box, W] = useWidth(720);
  const byKey = new Map(days.map((d) => [d.key, d]));
  const list: { key: string; label: string; long: string; d: PeriodStats | null }[] = [];
  for (let i = 29; i >= 0; i--) {
    const dt = new Date();
    dt.setDate(dt.getDate() - i);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    list.push({
      key,
      label: `${dt.getDate()}/${dt.getMonth() + 1}`,
      long: dt.toLocaleDateString("pt-PT", { weekday: "long", day: "numeric", month: "long" }),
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
  const bw = Math.max(4, step * 0.6);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const rough = max / 4;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const tickStep = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= rough) ?? rough;
  const ticks: number[] = [];
  for (let v = 0; v <= max; v += tickStep) ticks.push(v);
  const h = hover !== null ? list[hover] : null;
  const labelEvery = W < 480 ? 10 : 5;
  return (
    <div className="relative" ref={box}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${metric === "km" ? "Quilómetros percorridos" : "Energia gasta"} por dia nos últimos 30 dias`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--grid)" strokeDasharray={t === 0 ? undefined : "2 4"} />
            <text x={pad.l - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={10.5} fill="var(--text-secondary)" className="tabular">
              {fmt(t, "", t % 1 ? 1 : 0)}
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
            <text x={W - pad.r} y={y(avg) - 6} textAnchor="end" fontSize={10.5} fill="var(--text-secondary)" className="tabular">
              média {fmt(avg, unit)}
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
        {list.map((x, i) => (
          <rect key={x.key} x={pad.l + step * i} y={pad.t} width={step} height={H - pad.t - pad.b} fill="transparent" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />
        ))}
      </svg>
      {h && hover !== null ? (
        <Tooltip leftPct={((pad.l + step * hover + step / 2) / W) * 100}>
          <div className="mb-1 font-medium first-letter:uppercase">{h.long}</div>
          <TipRow label="Distância" value={fmt(h.d?.km ?? 0, "km")} strong={metric === "km"} />
          <TipRow label="Energia gasta" value={fmt(h.d?.kwhUsed ?? 0, "kWh")} strong={metric === "kwhUsed"} />
          {h.d?.kwhCharged ? <TipRow label="Carregado" value={fmt(h.d.kwhCharged, "kWh")} /> : null}
          {h.d?.trips ? <TipRow label="Viagens" value={String(h.d.trips)} /> : null}
        </Tooltip>
      ) : null}
    </div>
  );
}

function Tooltip({ leftPct, children }: { leftPct: number; children: React.ReactNode }) {
  const clamped = Math.max(14, Math.min(86, leftPct));
  return (
    <div
      className="pointer-events-none absolute -top-2 z-10 min-w-44 rounded-xl border border-line-strong bg-surface-1 px-3 py-2.5 text-xs shadow-pop"
      style={{ left: `${clamped}%`, transform: "translate(-50%, -100%)" }}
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
  const gid = useId();
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [box, W] = useWidth(1160);
  if (series.length < 2) return <p className="py-8 text-center text-sm text-ink-2">Ainda não há leituras suficientes.</p>;
  const H = 220;
  const pad = { l: 36, r: 8, t: 12, b: 26 };
  const t0 = series[0].t;
  const t1 = series[series.length - 1].t;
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
  const onMove = (e: React.MouseEvent) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    const sx = ((e.clientX - box.left) / box.width) * W;
    const t = t0 + ((sx - pad.l) / (W - pad.l - pad.r)) * (t1 - t0);
    let best = 0;
    for (let i = 1; i < series.length; i++) if (Math.abs(series[i].t - t) < Math.abs(series[best].t - t)) best = i;
    setHover(best);
  };
  const hp = hover !== null ? series[hover] : null;
  return (
    <div className="relative" ref={box}>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Nível da bateria nos últimos 14 dias" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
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
            {new Date(hp.t).toLocaleString("pt-PT", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
          </div>
          <div className="tabular text-sm font-semibold">{hp.soc}%</div>
        </Tooltip>
      ) : null}
    </div>
  );
}
