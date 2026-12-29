"use client";

import Link from "next/link";
import type { Json } from "@/lib/byd/types";
import { energySplit } from "@/lib/energy-split";
import { normalizeUnit, num } from "@/lib/format";
import type { Said } from "@/lib/i18n/message";
import { DistributionBar } from "../charts";
import { IconAlert, IconCheck, IconExternal, IconLeaf, IconPie, IconPin } from "../icons";
import { useI18n } from "../language";
import { MapsButton } from "../maps-button";
import { TripMap } from "../trip-map";
import { Card, EmptyState, Stat } from "../ui";
import type { OverviewResponse } from "./requests";

export function ConsumptionCard({ energy, rt, error }: { energy: Json | null; rt: Json | null; error?: Said }) {
  const { fmt, t } = useI18n();
  const cum = (energy?.cumulativeEnergyConsumption ?? {}) as Json;
  const near = (energy?.nearestEnergyConsumption ?? {}) as Json;
  const lifetime = num(cum.avgEvConsumption) ?? num(rt?.totalEnergy);
  const last50 = num(near.avgEvConsumption) ?? num(rt?.recent50kmEnergy) ?? num(rt?.nearestEnergyConsumption);
  const oil = num(cum.avgOilConsumption);
  const unit = normalizeUnit(cum.evUnit) || "kWh/100km";
  const delta = lifetime && last50 ? ((last50 - lifetime) / lifetime) * 100 : null;
  const max = Math.max(lifetime ?? 0, last50 ?? 0) || 1;
  return (
    <Card
      title={t("Consumption", "Consumo")}
      icon={<IconLeaf size={16} />}
      subtitle={t("Averages worked out by BYD", "Médias calculadas pela BYD")}
      error={error}
      className="md:col-span-2"
      action={
        <Link href="/history" className="text-xs font-semibold text-accent hover:underline pointer-coarse:py-2">
          {t("See by trip →", "Ver por viagem →")}
        </Link>
      }
    >
      <div className="grid gap-6 sm:grid-cols-[1fr_1.1fr] sm:items-center">
        <div className="grid grid-cols-2 gap-4">
          <Stat label={t("Overall average", "Média geral")} value={fmt(lifetime)} unit={unit} size="lg" />
          <Stat label={t("Last 50 km", "Últimos 50 km")} value={fmt(last50)} unit={normalizeUnit(near.evUnit) || "kWh/100km"} size="lg" />
          <Stat label={t("Energy in the last 50 km", "Energia nos últimos 50 km")} value={fmt(num(near.evConsumption))} unit={normalizeUnit(near.evValueUnit) || "kWh"} />
          {oil !== null ? <Stat label={t("Average fuel use", "Média de combustível")} value={fmt(oil)} unit={normalizeUnit(cum.oilUnit)} /> : null}
        </div>
        {lifetime !== null && last50 !== null ? (
          <div className="rounded-xl bg-surface-2 p-4">
            {[
              { label: t("Last 50 km", "Últimos 50 km"), v: last50, color: "var(--series-1)" },
              { label: t("Overall average", "Média geral"), v: lifetime, color: "var(--axis)" },
            ].map((b) => (
              <div key={b.label} className="mb-3 last:mb-0">
                <div className="mb-1.5 flex justify-between text-xs">
                  <span className="text-ink-2">{b.label}</span>
                  <span className="tabular font-medium">{fmt(b.v)}</span>
                </div>
                <div className="h-2 rounded-full bg-surface-3">
                  <div className="h-2 rounded-full" style={{ width: `${(b.v / max) * 100}%`, background: b.color }} />
                </div>
              </div>
            ))}
            {delta !== null && Math.abs(delta) >= 1 ? (
              <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-2">
                {delta < 0 ? <IconCheck size={14} className="text-good" /> : <IconAlert size={14} className="text-warning" />}
                <span>
                  {t("In the last 50 km you used", "Nos últimos 50 km gastou")}{" "}
                  <span className="font-semibold text-ink">
                    {fmt(Math.abs(delta), "%", 0)} {delta < 0 ? t("less", "menos") : t("more", "mais")}
                  </span>{" "}
                  {t("than your average.", "do que a sua média.")}
                </span>
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </Card>
  );
}

export function LocationCard({ gps, last, error }: { gps: Json | null; last?: OverviewResponse["lastGps"]; error?: Said }) {
  const { t, timeAgo, fmtDate } = useI18n();
  const nowLat = num(gps?.latitude);
  const nowLon = num(gps?.longitude);
  const current = nowLat !== null && nowLon !== null && !(nowLat === 0 && nowLon === 0);
  // Without a position in this reading, the last one stored, always with its time.
  const old = current ? null : (last ?? null);
  const lat = old ? old.lat : nowLat;
  const lon = old ? old.lon : nowLon;
  const valid = lat !== null && lon !== null && (current || old !== null);
  return (
    <Card
      title={t("Location", "Localização")}
      icon={<IconPin size={16} />}
      className="md:col-span-2 xl:col-span-1"
      subtitle={old ? `${t("Last known location", "Última localização conhecida")} · ${timeAgo(old.t)}` : current ? `GPS ${timeAgo(gps?.gpsTimeStamp ?? gps?.time)}` : undefined}
      error={error}
      action={
        valid ? (
          <MapsButton
            from="location"
            url={`https://www.google.com/maps?q=${lat},${lon}`}
            className="private-hide inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-accent ring-1 ring-inset ring-line transition hover:bg-surface-2"
          >
            Google Maps <IconExternal size={12} />
          </MapsButton>
        ) : null
      }
    >
      {valid ? (
        <div className="flex flex-1 flex-col">
          {old ? (
            <p className="mb-3 flex items-start gap-1.5 text-xs leading-snug text-ink-2">
              <IconAlert size={14} className="mt-px shrink-0 text-warning" />
              <span>
                {t("The car didn't send its current position. This one was recorded on", "O carro não enviou a posição atual. Esta foi registada em")}{" "}
                <span className="font-semibold text-ink">{fmtDate(old.t)}</span>.
              </span>
            </p>
          ) : null}
          <div className="private-text">
            <TripMap points={[{ lat, lon }]} height={210} />
          </div>
          <div className="private-text tabular mt-3 font-mono text-xs text-ink-3">
            {lat.toFixed(5)}, {lon.toFixed(5)}
          </div>
        </div>
      ) : (
        <EmptyState icon={<IconPin />} title={t("Location unavailable", "Localização indisponível")}>
          {t("The car hasn't sent its GPS position yet.", "O carro ainda não enviou a posição GPS.")}
        </EmptyState>
      )}
    </Card>
  );
}

/** Only there when BYD says how the energy was split. A failed request shows its error on the Consumption card. */
export function DistributionCard({ energy }: { energy: Json | null }) {
  const { t } = useI18n();
  const split = energySplit(energy);
  if (!split) return null;
  const parts = [
    { label: t("Driving", "Tração"), value: split.drive },
    { label: t("Climate", "Climatização"), value: split.climate },
    { label: t("Electronics", "Eletrónica"), value: split.electronics },
    { label: t("Other", "Outros"), value: split.other },
  ];
  return (
    <Card title={t("Where the energy went", "Para onde foi a energia")} icon={<IconPie size={16} />} subtitle={t("Last 50 km", "Últimos 50 km")} className="md:col-span-2 xl:col-span-3">
      <DistributionBar parts={parts} />
    </Card>
  );
}
