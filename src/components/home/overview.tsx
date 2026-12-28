"use client";

import { memo, type ReactNode } from "react";
import { useI18n } from "../language";
import { RawData } from "../raw-data";
import type { OverviewResponse } from "./requests";
import { ChargingCard, ClimateCard, NotificationsCard, SecurityCard, SystemsCard, TiresCard } from "./state-cards";
import { ConsumptionCard, DistributionCard, LocationCard } from "./consumption-cards";
import { MaintenanceCard, VehicleCard } from "./vehicle-cards";

function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="col-span-full mt-4 text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">{children}</h2>;
}

/** Below the first screen and heavy to draw: only when what it shows changes. */
export const Overview = memo(function Overview({ data, searches }: { data: OverviewResponse; searches: number }) {
  const { t } = useI18n();
  const rt = data.realtime;
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      <SectionTitle>{t("Location and consumption", "Localização e consumo")}</SectionTitle>
      <LocationCard gps={data.gps} last={data.lastGps} error={data.errors.gps} />
      <ConsumptionCard energy={data.energy} rt={rt} error={data.errors.energy} />
      <DistributionCard energy={data.energy} />

      <SectionTitle>{t("Vehicle state", "Estado do veículo")}</SectionTitle>
      <SecurityCard rt={rt} />
      <TiresCard rt={rt} />
      <ClimateCard rt={rt} />
      <SystemsCard rt={rt} admin={!!data.allData} />
      <ChargingCard ch={data.charging} rt={rt} error={data.errors.charging} />
      <NotificationsCard items={data.notifications} error={data.errors.notifications} />

      <SectionTitle>{t("Vehicle", "Veículo")}</SectionTitle>
      <MaintenanceCard records={data.maintenance} error={data.errors.maintenance} />
      <VehicleCard vehicle={data.vehicle} admin={!!data.allData} />
      {data.allData ? (
        <div id="all-data" className="scroll-mt-20 md:col-span-2 xl:col-span-3">
          {/* Each use of the search tool remounts it, already open. */}
          <RawData key={searches} data={data} startOpen={searches > 0} />
        </div>
      ) : null}
    </div>
  );
});
