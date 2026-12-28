"use client";

import { track } from "@/lib/analytics/track";
import { type BreakdownKind, breakdownLabel, monthLabel, weekLabel } from "@/lib/history/period";
import type { HistoryReport, PeriodStats } from "@/lib/history/types";
import { IconChart, IconChevron } from "../icons";
import { useI18n } from "../language";
import { EmptyState, Segmented } from "../ui";

export function BreakdownTable({ rows, kind, currency }: { rows: PeriodStats[]; kind: BreakdownKind; currency: string }) {
  const loc = useI18n();
  const { fmt, money, t } = loc;
  if (!rows.length) return <EmptyState icon={<IconChart />} title={t("No data in this period", "Sem dados neste período")} />;
  return (
    <table className="tabular w-full text-sm">
      <thead className="text-xs text-ink-3">
        <tr>
          <th className="pb-2 text-left font-medium">{kind === "month" ? t("Month", "Mês") : kind === "week" ? t("Week", "Semana") : t("Day", "Dia")}</th>
          <th className="pb-2 text-right font-medium">km</th>
          <th className="pb-2 text-right font-medium">kWh/100</th>
          <th className="pb-2 text-right font-medium">{t("Charged", "Carregado")}</th>
          <th className="pb-2 text-right font-medium">{t("Cost", "Custo")}</th>
        </tr>
      </thead>
      <tbody>
        {[...rows].reverse().map((m) => (
          <tr key={m.key} className="border-t border-line">
            <td className="py-2.5 font-medium">{breakdownLabel(kind, m.key, loc.lang)}</td>
            <td className="py-2.5 text-right">{fmt(m.km)}</td>
            <td className="py-2.5 text-right">{fmt(m.kwhPer100)}</td>
            <td className="py-2.5 text-right">{fmt(m.kwhCharged, "kWh")}</td>
            <td className="py-2.5 text-right">{money(m.cost, currency)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** All / Month / Week, the period itself and previous/next; only periods with trips or charges are offered. */
export function PeriodBar({ r, onChange, loading }: { r: HistoryReport; onChange: (id: string) => void; loading: boolean }) {
  const loc = useI18n();
  const { t } = loc;
  const kind = r.period.kind;
  const list = kind === "month" ? r.periods.months.map((k) => `m:${k}`) : kind === "week" ? r.periods.weeks.map((k) => `w:${k}`) : [];
  if (kind !== "all" && !list.includes(r.period.id)) list.unshift(r.period.id);
  list.sort().reverse();
  const at = list.indexOf(r.period.id);
  const older = at >= 0 && at < list.length - 1 ? list[at + 1] : null;
  const newer = at > 0 ? list[at - 1] : null;
  const pick = (k: "all" | "month" | "week") => {
    track("history_period", { period: k });
    if (k === "all") return onChange("all");
    const first = k === "month" ? r.periods.months[0] : r.periods.weeks[0];
    if (first) onChange(`${k === "month" ? "m" : "w"}:${first}`);
  };
  const nav = "grid h-9 w-9 shrink-0 place-items-center rounded-lg text-ink-2 ring-1 ring-inset ring-line transition hover:bg-surface-2 hover:text-ink disabled:opacity-40 disabled:hover:bg-transparent";
  return (
    <div className="glass flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3">
      <Segmented
        label={t("Period", "Período")}
        value={kind}
        onChange={pick}
        options={[
          { value: "all", label: t("All", "Tudo") },
          { value: "month", label: t("Month", "Mês") },
          { value: "week", label: t("Week", "Semana") },
        ]}
      />
      {kind === "all" ? (
        <span className="text-sm text-ink-2">{t("All history · daily chart of the last 30 days", "Todo o histórico · gráfico diário dos últimos 30 dias")}</span>
      ) : (
        <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
          <button className={nav} onClick={() => older && onChange(older)} disabled={!older} aria-label={kind === "month" ? t("Previous month", "Mês anterior") : t("Previous week", "Semana anterior")}>
            <IconChevron size={16} className="rotate-90" />
          </button>
          <select
            aria-label={kind === "month" ? t("Choose month", "Escolher mês") : t("Choose week", "Escolher semana")}
            value={r.period.id}
            onChange={(e) => onChange(e.target.value)}
            className="h-9 min-w-0 flex-1 rounded-lg bg-surface-1 px-3 text-sm text-ink ring-1 ring-inset ring-line sm:w-64 sm:flex-none"
          >
            {list.map((id) => (
              <option key={id} value={id}>
                {kind === "month" ? monthLabel(id.slice(2), loc.lang) : weekLabel(id.slice(2), loc.lang)}
              </option>
            ))}
          </select>
          <button className={nav} onClick={() => newer && onChange(newer)} disabled={!newer} aria-label={kind === "month" ? t("Next month", "Mês seguinte") : t("Next week", "Semana seguinte")}>
            <IconChevron size={16} className="-rotate-90" />
          </button>
        </div>
      )}
      {loading ? <span className="text-xs text-ink-3">{t("Loading…", "A carregar…")}</span> : null}
    </div>
  );
}
