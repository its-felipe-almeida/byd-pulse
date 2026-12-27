"use client";

import { useMemo, useState } from "react";
import { track } from "@/lib/analytics/track";
import type { Json, VehicleOverview } from "@/lib/byd/types";
import { pair, type Pair } from "@/lib/i18n/lang";
import { IconChevron, IconData, IconSearch } from "./icons";
import { isSensitive } from "./sensitive";
import { useI18n } from "./language";
import { AdminMark } from "./ui";

const SECTIONS: [keyof VehicleOverview, Pair][] = [
  ["realtime", pair("Real-time telemetry", "Telemetria em tempo real")],
  ["charging", pair("Charging", "Carregamento")],
  ["energy", pair("Energy consumption", "Consumo de energia")],
  ["gps", pair("GPS", "GPS")],
  ["vehicle", pair("Vehicle record", "Registo do veículo")],
  ["maintenance", pair("Maintenance", "Manutenção")],
  ["notifications", pair("Messages", "Mensagens")],
];

function flatten(value: unknown, prefix = "", out: [string, string][] = []): [string, string][] {
  if (value && typeof value === "object") {
    const entries = Array.isArray(value) ? value.map((v, i) => [String(i), v] as const) : Object.entries(value as Json);
    if (Array.isArray(value) && value.every((v) => v === null || typeof v !== "object")) {
      out.push([prefix, value.join(", ")]);
      return out;
    }
    for (const [k, v] of entries) flatten(v, prefix ? `${prefix}.${k}` : k, out);
  } else {
    out.push([prefix, value === null || value === undefined ? "null" : String(value)]);
  }
  return out;
}

/** Every field the BYD cloud returned, searchable. Only the administrator receives them (lib/byd/visible.ts). */
export function RawData({ data, startOpen = false }: { data: VehicleOverview; startOpen?: boolean }) {
  const { say, t } = useI18n();
  const [open, setOpen] = useState(startOpen);
  const [query, setQuery] = useState("");
  const rows = useMemo(
    () =>
      SECTIONS.map(([key, label]) => ({
        key,
        label,
        // A section BYD sent nothing for (null, [] or {}) has no rows, so it is not shown.
        rows: flatten(data[key]).filter(([k, v]) => k !== "" || (v !== "null" && v !== "")),
      })).filter((s) => s.rows.length > 0),
    [data],
  );
  const q = query.trim().toLowerCase();
  const total = rows.reduce((s, r) => s + r.rows.length, 0);

  return (
    <section className="glass relative rounded-3xl">
      <button
        className="flex w-full items-center justify-between gap-3 rounded-3xl p-5 text-left transition hover:bg-surface-2/50"
        onClick={() => {
          if (!open) track("raw_data_open", { from: "list" });
          setOpen(!open);
        }}
        aria-expanded={open}
      >
        <div className="flex items-start gap-3">
          <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface-2 text-ink-2">
            <IconData size={16} />
          </span>
          <div>
            <h2 className="flex flex-wrap items-center gap-2 text-[15px] font-semibold leading-tight">
              {t("All data", "Todos os dados")} <AdminMark tag />
            </h2>
            <p className="mt-1 text-xs text-ink-2">{t(`${total} raw fields returned by BYD's cloud, for diagnosis`, `${total} campos em bruto devolvidos pela nuvem da BYD, para diagnóstico`)}</p>
          </div>
        </div>
        <IconChevron className={`shrink-0 text-ink-2 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open ? (
        <div className="border-t border-line p-5">
          <label className="relative mb-4 block">
            <span className="sr-only">{t("Filter fields", "Filtrar campos")}</span>
            <IconSearch size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("Filter fields (e.g. tire, temp, charge)…", "Filtrar campos (ex.: tire, temp, charge)…")}
              className="h-10 w-full rounded-lg bg-surface-2 pl-9 pr-3 text-sm outline-none ring-1 ring-inset ring-line transition focus:ring-2 focus:ring-accent"
            />
          </label>
          {Object.keys(data.errors).length ? (
            <div className="mb-4 rounded-lg bg-serious/10 p-3 text-xs text-serious ring-1 ring-inset ring-serious/30">
              {Object.entries(data.errors).map(([k, v]) => (
                <div key={k}>
                  {k}: {say(v)}
                </div>
              ))}
            </div>
          ) : null}
          <div className="grid gap-6 lg:grid-cols-2">
            {rows.map((section) => {
              const filtered = section.rows.filter(([k, v]) => !q || k.toLowerCase().includes(q) || v.toLowerCase().includes(q));
              if (!filtered.length) return null;
              return (
                <div key={section.key}>
                  <h3 className="mb-2 flex items-center justify-between text-sm font-semibold">
                    {t(section.label)}
                    <span className="text-xs font-normal text-ink-3">{filtered.length}</span>
                  </h3>
                  <div className="scroll-thin max-h-96 overflow-auto rounded-xl ring-1 ring-inset ring-line">
                    <table className="w-full text-xs">
                      <tbody>
                        {filtered.map(([k, v]) => (
                          <tr key={k} className="border-b border-line last:border-b-0 hover:bg-surface-2">
                            <td className="px-3 py-1.5 font-mono text-ink-2">{k}</td>
                            <td className="tabular break-all px-3 py-1.5 text-right font-mono">
                              <span className={isSensitive(k) ? "private-text" : undefined}>{v}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </section>
  );
}
