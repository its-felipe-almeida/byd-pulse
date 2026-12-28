"use client";

import { Fragment, useState } from "react";
import { track } from "@/lib/analytics/track";
import type { Trip } from "@/lib/history/types";
import type { I18n } from "@/lib/i18n";
import { pair } from "@/lib/i18n/lang";
import { IconChevron, IconExternal, IconPin, IconRoute } from "../icons";
import { useI18n } from "../language";
import { MapsButton } from "../maps-button";
import { TripMap } from "../trip-map";
import { AdminMark, Card, EmptyState } from "../ui";
import { CostFigure, Figure, FIGURES } from "./charges";
import { Pager, TD, TH, usePages } from "./pager";
import { PriceCost } from "./price-cost";
import { DAY, SocRange } from "./shared";
import { TripReadings } from "./trip-readings";

export function TripMapCard({ trips, selected, onSelect }: { trips: Trip[]; selected: number | null; onSelect: (start: number) => void }) {
  const { date, fmt, t, time } = useI18n();
  const withGps = trips.filter((x) => x.path.length > 0);
  const trip = withGps.find((x) => x.start === selected) ?? withGps[0] ?? null;
  const directions = (x: Trip) => {
    const a = x.path[0];
    const b = x.path[x.path.length - 1];
    const mid = x.path.slice(1, -1).filter((_, i, arr) => arr.length <= 8 || i % Math.ceil(arr.length / 8) === 0);
    const q = new URLSearchParams({ api: "1", origin: `${a.lat},${a.lon}`, destination: `${b.lat},${b.lon}`, travelmode: "driving" });
    if (mid.length) q.set("waypoints", mid.map((p) => `${p.lat},${p.lon}`).join("|"));
    return `https://www.google.com/maps/dir/?${q}`;
  };
  return (
    <div id="trip-map" className="scroll-mt-20">
      <Card
        title={t("Trip map", "Mapa das viagens")}
        wideAction
        icon={<IconPin size={16} />}
        subtitle={t("Departure, GPS points recorded along the way (about 1 every 5 minutes) and arrival. Between points the track is a straight line. ≈ marks a position taken from a nearby reading with the same odometer.", "Partida, pontos GPS gravados pelo caminho (cerca de 1 a cada 5 minutos) e chegada. Entre pontos o traço é uma linha reta. ≈ marca uma posição tirada de uma leitura vizinha com o mesmo conta-km.")}
        action={
          withGps.length ? (
            <select
              aria-label={t("Choose trip", "Escolher viagem")}
              value={trip?.start ?? ""}
              onChange={(e) => onSelect(Number(e.target.value))}
              className="h-9 w-full rounded-lg bg-surface-1 px-3 text-sm text-ink ring-1 ring-inset ring-line sm:w-auto"
            >
              {withGps.map((x) => (
                <option key={x.start} value={x.start}>
                  {date(x.start, DAY)}, {time(x.start)} · {fmt(x.km, "km")}
                </option>
              ))}
            </select>
          ) : null
        }
      >
        {trip ? (
          <>
            <TripMap points={trip.path} />
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink-2">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-good ring-2 ring-white/70" /> {t("Departure", "Partida")} {trip.approximate ? "≈ " : ""}
                {time(trip.start)}
                {!trip.from ? <span className="text-ink-3">{t("(no position)", "(sem posição)")}</span> : trip.fromApprox ? <span className="text-ink-3">{t("(position ≈, previous reading)", "(posição ≈, leitura anterior)")}</span> : null}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-critical ring-2 ring-white/70" /> {t("Arrival", "Chegada")} {time(trip.end)}
                {!trip.to ? <span className="text-ink-3">{t("(no position)", "(sem posição)")}</span> : trip.toApprox ? <span className="text-ink-3">{t("(position ≈, already parked)", "(posição ≈, já estacionado)")}</span> : null}
              </span>
              <span className="tabular">
                {fmt(trip.km, "km")} · {trip.path.length} {trip.path.length === 1 ? t("GPS point", "ponto GPS") : t("GPS points", "pontos GPS")}
              </span>
              {trip.path.length > 1 ? (
                <MapsButton from="trip" url={directions(trip)} className="ml-auto inline-flex items-center gap-0.5 font-medium text-accent hover:underline pointer-coarse:py-2">
                  {t("Open in Google Maps", "Abrir no Google Maps")} <IconExternal size={11} />
                </MapsButton>
              ) : null}
            </div>
          </>
        ) : (
          <EmptyState icon={<IconPin />} title={t("No trips with GPS yet", "Ainda sem viagens com GPS")}>
            {t("The route appears after a trip with the server running. The position is read during the trip, about once every 5 minutes.", "O trajeto aparece depois de uma viagem com o servidor a correr. A posição é lida durante a viagem, cerca de 1 vez a cada 5 minutos.")}
          </EmptyState>
        )}
      </Card>
    </div>
  );
}

export function TripTable({
  trips: all,
  currency,
  onShow,
  admin,
  vin,
  onPriceChange,
}: {
  trips: Trip[];
  currency: string;
  onShow: (start: number) => void;
  /** Shows the readings behind each trip, a diagnostic. */
  admin: boolean;
  vin: string;
  onPriceChange: () => void;
}) {
  const loc = useI18n();
  const { date, fmt, t, time } = loc;
  const { rows: trips, pager } = usePages(all);
  const [open, setOpen] = useState<Set<number>>(new Set());
  if (!all.length)
    return (
      <EmptyState icon={<IconRoute />} title={t("No trips recorded yet", "Nenhuma viagem registada ainda")}>
        {t("Trips appear here after you drive with the server running.", "As viagens aparecem aqui depois de conduzir com o servidor a correr.")}
      </EmptyState>
    );
  const toggle = (start: number) => {
    if (!open.has(start)) track("trip_data_open");
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(start)) n.delete(start);
      else n.add(start);
      return n;
    });
  };
  const approxTitle = t("Short trip: the battery is measured in steps of 1%, so the value is approximate", "Viagem curta: a bateria é medida em passos de 1 %, por isso o valor é aproximado");
  const km = all.reduce((sum, x) => sum + x.km, 0);
  const expand = (x: Trip) => (
    <button
      onClick={() => toggle(x.start)}
      aria-expanded={open.has(x.start)}
      aria-label={open.has(x.start) ? t("Hide readings", "Esconder leituras") : t("Show readings", "Mostrar leituras")}
      className="grid h-7 w-7 place-items-center rounded-md text-ink-2 ring-1 ring-inset ring-line transition hover:bg-surface-2 hover:text-ink"
    >
      <IconChevron size={14} className={`transition ${open.has(x.start) ? "rotate-180" : ""}`} />
    </button>
  );
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3">
        <span className="tabular text-xs text-ink-2">
          {fmt(all.length, "", 0)} {all.length === 1 ? t("trip", "viagem") : t("trips", "viagens")} · {fmt(km, "km")}
        </span>
      </div>

      <ul className="divide-y divide-line border-t border-line lg:hidden">
        {trips.map((x) => (
          <li key={x.start} className="px-5 py-3.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-medium first-letter:uppercase">{date(x.start, DAY)}</span>
              <span className="tabular whitespace-nowrap text-sm font-semibold">{fmt(x.km, "km")}</span>
            </div>
            <div className="tabular mt-0.5 text-xs text-ink-2">
              {x.approximate ? "≈ " : ""}
              <span title={startTitle(x, loc)}>{time(x.start)}–{time(x.end)}</span>
            </div>
            <div className={FIGURES}>
              <Figure label={t("Consumption", "Consumo")} note={x.kwhPer100 === null ? null : "kWh/100 km"}>
                {x.lowPrecision ? "≈ " : ""}
                {fmt(x.kwhPer100)}
              </Figure>
              <Figure label={t("Avg. speed", "Vel. média")} note={x.avgSpeed === null ? speed(x, loc) : null}>
                {x.avgSpeed === null ? "—" : speed(x, loc)}
              </Figure>
              <CostFigure>
                <PriceCost kind="trip" item={x} currency={currency} vin={vin} onSaved={onPriceChange} />
              </CostFigure>
            </div>
            <div className="mt-2 flex items-center gap-4">
              {x.path.length ? (
                <button onClick={() => onShow(x.start)} className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline pointer-coarse:py-2">
                  <IconPin size={12} /> {t("See on map", "Ver no mapa")}
                </button>
              ) : null}
              {admin ? (
                <button onClick={() => toggle(x.start)} aria-expanded={open.has(x.start)} className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline pointer-coarse:py-2">
                  <IconChevron size={12} className={`transition ${open.has(x.start) ? "rotate-180" : ""}`} />
                  {open.has(x.start) ? t("Hide readings", "Esconder leituras") : t("Readings", "Leituras")} <AdminMark />
                </button>
              ) : null}
            </div>
            {open.has(x.start) ? (
              <div className="mt-3">
                <TripReadings vin={vin} trip={x} />
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto lg:block">
        <table className="tabular w-full text-sm">
          <thead className="border-y border-line bg-surface-2/60 text-xs text-ink-2">
            <tr>
              {admin ? (
                <th className={`${TH} w-10`}>
                  <AdminMark />
                  <span className="sr-only">{t("Readings", "Leituras")}</span>
                </th>
              ) : null}
              <th className={`${TH} text-left`}>{t("Date", "Data")}</th>
              <th className={`${TH} text-left`}>{t("Time", "Horário")}</th>
              <th className={`${TH} text-right`}>{t("Distance", "Distância")}</th>
              <th className={`${TH} text-left`}>{t("Battery", "Bateria")}</th>
              <th className={`${TH} text-right`}>{t("Energy", "Energia")}</th>
              <th className={`${TH} text-right`}>{t("Consumption", "Consumo")}</th>
              <th className={`${TH} text-right`}>{t("Avg. speed", "Vel. média")}</th>
              <th className={`${TH} text-right`}>{t("Cost", "Custo")}</th>
              <th className={`${TH} text-right`}>{t("Route", "Trajeto")}</th>
            </tr>
          </thead>
          <tbody>
            {trips.map((x) => (
              <Fragment key={x.start}>
                <tr className={`border-b border-line transition hover:bg-surface-2/60 ${open.has(x.start) ? "bg-surface-2/40" : ""}`}>
                  {admin ? <td className={TD}>{expand(x)}</td> : null}
                  <td className={`${TD} font-medium first-letter:uppercase`}>{date(x.start, DAY)}</td>
                  <td className={`${TD} text-ink-2`}>
                    {x.approximate ? "≈ " : ""}
                    <span title={startTitle(x, loc)}>{time(x.start)} – {time(x.end)}</span>
                  </td>
                  <td className={`${TD} text-right font-semibold`}>{fmt(x.km, "km")}</td>
                  <td className={TD}>{x.socStart !== null && x.socEnd !== null ? <SocRange from={x.socStart} to={x.socEnd} /> : <span className="text-ink-3">—</span>}</td>
                  <td className={`${TD} text-right`}>{fmt(x.kwh, "kWh")}</td>
                  <td className={`${TD} text-right`} title={x.lowPrecision ? approxTitle : undefined}>
                    {x.lowPrecision ? <span className="text-ink-3">≈ </span> : ""}
                    {fmt(x.kwhPer100)} <span className="text-xs text-ink-3">kWh/100km</span>
                  </td>
                  <td className={`${TD} text-right`}>{speed(x, loc)}</td>
                  <td className={`${TD} text-right`}>
                    <PriceCost kind="trip" item={x} currency={currency} vin={vin} onSaved={onPriceChange} />
                  </td>
                  <td className={`${TD} whitespace-nowrap text-right`}>
                    {x.path.length ? (
                      <button onClick={() => onShow(x.start)} className="inline-flex items-center gap-1 font-medium text-accent hover:underline pointer-coarse:py-2">
                        <IconPin size={12} /> {t("See on map", "Ver no mapa")}
                      </button>
                    ) : (
                      <span className="text-ink-3">—</span>
                    )}
                  </td>
                </tr>
                {open.has(x.start) ? (
                  <tr className="border-b border-line bg-surface-2/40">
                    <td colSpan={10} className="px-5 pb-4 pt-1">
                      <TripReadings vin={vin} trip={x} />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      <Pager list="trips" {...pager} />
    </>
  );
}

const NO_SPEED =
  pair("No average speed: no reading caught the car moving, so the real departure time isn't known.", "Sem velocidade média: nenhuma leitura apanhou o carro em andamento, por isso a hora real de partida não é conhecida.");

function speed(trip: Trip, { t, fmt }: I18n) {
  if (trip.avgSpeed !== null) return fmt(trip.avgSpeed, "km/h", 0);
  return (
    <span className="text-[11px] text-ink-3 lg:text-xs" title={t(NO_SPEED)}>
      {t("no readings while moving", "sem leituras em andamento")}
    </span>
  );
}

function startTitle(trip: Trip, { t, time }: I18n): string | undefined {
  if (trip.startAfter === undefined) return undefined;
  return t(`Left between ${time(trip.startAfter)} and ${time(trip.end)}: the departure time shown is an estimate.`, `Partiu entre as ${time(trip.startAfter)} e as ${time(trip.end)}: a hora de partida mostrada é uma estimativa.`);
}
