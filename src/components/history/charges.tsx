"use client";

import { Fragment, type ReactNode, useMemo, useState } from "react";
import { track } from "@/lib/analytics/track";
import type { ChargeSession } from "@/lib/history/types";
import { IconBolt, IconExternal, IconPin, IconPlug } from "../icons";
import { useI18n } from "../language";
import { MapsButton } from "../maps-button";
import { TripMap } from "../trip-map";
import { EmptyState, Pill } from "../ui";
import { Pager, TD, TH, usePages } from "./pager";
import { PriceCost } from "./price-cost";
import { DAY, duration, SocRange } from "./shared";

function KindPill({ kind }: { kind: "AC" | "DC" | null }) {
  const { t } = useI18n();
  if (!kind) return <span className="text-ink-3">—</span>;
  return kind === "DC" ? (
    <Pill tone="accent" icon={<IconBolt size={12} />}>
      {t("Fast DC", "DC rápido")}
    </Pill>
  ) : (
    <Pill tone="neutral" icon={<IconPlug size={12} />}>
      AC
    </Pill>
  );
}

/** Range the charge added, as the car showed it. ≈ marks the ones worked out from the battery %. */
function KmAdded({ c }: { c: ChargeSession }) {
  const { fmt, t } = useI18n();
  if (c.kmAdded === null) return <span className="text-ink-3">—</span>;
  return (
    <span
      title={
        c.kmEstimated
          ? t("Estimated from the percentage charged: the car didn't give the range at the start and end of this charge", "Estimativa pela percentagem carregada: o carro não indicou a autonomia no início e no fim desta carga")
          : t("Range shown by the car at the end of the charge minus the one at the start", "Autonomia indicada pelo carro no fim da carga menos a do início")
      }
    >
      {c.kmEstimated ? <span className="text-ink-3">≈ </span> : null}+{fmt(c.kmAdded, "km", 0)}
    </span>
  );
}

/**
 * One figure of a charge or trip on the phone: label, value and a small note, always in that order,
 * so both lists line up on the same three columns.
 */
export function Figure({ label, note, children }: { label: string; note?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] text-ink-3">{label}</div>
      <div className="mt-0.5 whitespace-nowrap font-medium text-ink">{children}</div>
      {note ? <div className="text-[11px] leading-snug text-ink-3">{note}</div> : null}
    </div>
  );
}

/** Third column: the cost, on the right. On very narrow phones, and while its price is edited, it takes its own line. */
export function CostFigure({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="col-span-2 flex items-start justify-between gap-3 min-[390px]:col-span-1 min-[390px]:block min-[390px]:text-right has-[form]:col-span-full has-[form]:flex has-[form]:text-left">
      <div className="text-[11px] text-ink-3">{t("Cost", "Custo")}</div>
      <div className="min-[390px]:mt-0.5">{children}</div>
    </div>
  );
}

/** Opens and closes the map of where a charge took place. */
function PlaceButton({ c, open, onToggle }: { c: ChargeSession; open: boolean; onToggle: () => void }) {
  const { t } = useI18n();
  if (c.lat === null || c.lon === null)
    return (
      <span className="text-xs text-ink-3" title={t("The car gave no position while it was parked for this charge", "O carro não deu nenhuma posição enquanto esteve parado nesta carga")}>
        {t("No location", "Sem localização")}
      </span>
    );
  return (
    <button onClick={onToggle} aria-expanded={open} className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-accent hover:underline pointer-coarse:py-2">
      <IconPin size={12} /> {open ? t("Hide map", "Esconder mapa") : t("See on map", "Ver no mapa")}
    </button>
  );
}

/** Where a charge took place: map, coordinates and Google Maps. Blurred in privacy mode. */
function ChargePlace({ c }: { c: ChargeSession }) {
  const { t } = useI18n();
  const { lat, lon } = c;
  const points = useMemo(() => (lat === null || lon === null ? [] : [{ lat, lon }]), [lat, lon]);
  if (lat === null || lon === null) return null;
  return (
    <div className="private-text">
      <TripMap points={points} height={220} label={t("Place of the charge on the map", "Local da carga no mapa")} />
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        <span className="tabular font-mono text-ink-2">
          {lat.toFixed(5)}, {lon.toFixed(5)}
        </span>
        {c.placeApprox ? <span className="text-ink-3">{t("≈ from a nearby reading with the same odometer", "≈ de uma leitura vizinha com o mesmo conta-km")}</span> : null}
        <MapsButton from="charge" url={`https://www.google.com/maps?q=${lat},${lon}`} className="ml-auto inline-flex items-center gap-0.5 font-medium text-accent hover:underline pointer-coarse:py-2">
          {t("Open in Google Maps", "Abrir no Google Maps")} <IconExternal size={11} />
        </MapsButton>
      </div>
    </div>
  );
}

export const FIGURES = "tabular mt-3 grid grid-cols-2 gap-x-2 gap-y-2.5 text-[13px] min-[390px]:grid-cols-[5.5rem_1fr_auto] sm:grid-cols-3";

export function ChargeTable({ charges: all, currency, vin, onPriceChange }: { charges: ChargeSession[]; currency: string; vin: string; onPriceChange: () => void }) {
  const { date, fmt, t, time } = useI18n();
  const { rows: charges, pager } = usePages(all);
  const [mapOpen, setMapOpen] = useState<number | null>(null);
  const toggleMap = (start: number) => {
    if (mapOpen !== start) track("charge_map_open");
    setMapOpen(mapOpen === start ? null : start);
  };
  if (!all.length)
    return (
      <EmptyState icon={<IconBolt />} title={t("No charges recorded yet", "Nenhuma carga registada ainda")}>
        {t("Charges appear here as soon as the car starts charging with the server running.", "As cargas aparecem aqui assim que o carro começar a carregar com o servidor a correr.")}
      </EmptyState>
    );
  return (
    <>
      {/* Mobile: cards */}
      <ul className="divide-y divide-line border-t border-line lg:hidden">
        {charges.map((c) => (
          <li key={c.start} className="px-5 py-3.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-medium first-letter:uppercase">{date(c.start, DAY)}</span>
              <span className="tabular whitespace-nowrap text-sm font-semibold">{fmt(c.kwh, "kWh")}</span>
            </div>
            <div className="tabular mt-0.5 flex items-baseline justify-between gap-3 text-xs text-ink-2">
              <span>
                {c.approximate ? "≈ " : ""}
                {time(c.start)}–{time(c.end)} · {duration(c.end - c.start)}
              </span>
              <span className="whitespace-nowrap">
                <KmAdded c={c} />
              </span>
            </div>
            <div className={FIGURES}>
              <Figure label={t("Battery", "Bateria")}>
                {c.socStart}% → {c.socEnd}%
              </Figure>
              <Figure label={t("Power", "Potência")} note={c.kind === "DC" ? t("Fast DC", "DC rápido") : c.kind}>
                {fmt(c.maxPowerKw ?? c.avgPowerKw, "kW")}
              </Figure>
              <CostFigure>
                <PriceCost kind="charge" item={c} currency={currency} vin={vin} onSaved={onPriceChange} />
              </CostFigure>
            </div>
            <div className="mt-2">
              <PlaceButton c={c} open={mapOpen === c.start} onToggle={() => toggleMap(c.start)} />
            </div>
            {mapOpen === c.start ? (
              <div className="mt-2">
                <ChargePlace c={c} />
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {/* Desktop: table */}
      <div className="hidden overflow-x-auto lg:block">
        <table className="tabular w-full text-sm">
          <thead className="border-y border-line bg-surface-2/60 text-xs text-ink-2">
            <tr>
              <th className={`${TH} text-left`}>{t("Date", "Data")}</th>
              <th className={`${TH} text-left`}>{t("Time", "Horário")}</th>
              <th className={`${TH} text-right`}>{t("Duration", "Duração")}</th>
              <th className={`${TH} text-left`}>{t("Battery", "Bateria")}</th>
              <th className={`${TH} text-right`}>{t("Energy", "Energia")}</th>
              <th className={`${TH} text-right`}>{t("Km added", "Km adicionados")}</th>
              <th className={`${TH} text-right`}>{t("Power", "Potência")}</th>
              <th className={`${TH} text-left`}>{t("Type", "Tipo")}</th>
              <th className={`${TH} text-right`}>{t("Cost", "Custo")}</th>
              <th className={`${TH} text-right`}>{t("Place", "Local")}</th>
            </tr>
          </thead>
          <tbody>
            {charges.map((c) => (
              <Fragment key={c.start}>
                <tr className="border-b border-line transition last:border-b-0 hover:bg-surface-2/60">
                  <td className={`${TD} font-medium first-letter:uppercase`}>{date(c.start, DAY)}</td>
                  <td className={`${TD} text-ink-2`}>
                    {c.approximate ? "≈ " : ""}
                    {time(c.start)} – {time(c.end)}
                  </td>
                  <td className={`${TD} text-right`}>{duration(c.end - c.start)}</td>
                  <td className={TD}>
                    <SocRange from={c.socStart} to={c.socEnd} />
                  </td>
                  <td className={`${TD} text-right font-semibold`}>{fmt(c.kwh, "kWh")}</td>
                  <td className={`${TD} whitespace-nowrap text-right`}>
                    <KmAdded c={c} />
                  </td>
                  <td className={`${TD} text-right`}>{fmt(c.maxPowerKw ?? c.avgPowerKw, "kW")}</td>
                  <td className={TD}>
                    <KindPill kind={c.kind} />
                  </td>
                  <td className={`${TD} text-right`}>
                    <PriceCost kind="charge" item={c} currency={currency} vin={vin} onSaved={onPriceChange} />
                  </td>
                  <td className={`${TD} text-right`}><PlaceButton c={c} open={mapOpen === c.start} onToggle={() => toggleMap(c.start)} /></td>
                </tr>
                {mapOpen === c.start ? (
                  <tr className="border-b border-line bg-surface-2/40 last:border-b-0">
                    <td colSpan={10} className="px-5 pb-4 pt-3">
                      <ChargePlace c={c} />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <Pager list="charges" {...pager} />
    </>
  );
}
