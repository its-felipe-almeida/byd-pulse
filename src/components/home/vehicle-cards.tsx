"use client";

import type { Json } from "@/lib/byd/types";
import { num, str } from "@/lib/format";
import type { Said } from "@/lib/i18n/message";
import { IconCar, IconWrench } from "../icons";
import { useI18n } from "../language";
import { AdminMark, Card, EmptyState, Row } from "../ui";

export function MaintenanceCard({ records, error }: { records: Json[] | null; error?: Said }) {
  const { fmt, fmtDate, t } = useI18n();
  return (
    <Card title={t("Maintenance", "Manutenção")} icon={<IconWrench size={16} />} subtitle={t("Services recorded by BYD", "Revisões registadas na BYD")} error={error}>
      {records && records.length ? (
        <ul className="space-y-2">
          {records.map((r, i) => (
            <li key={String(r.ro_no ?? i)} className="flex items-start gap-3 rounded-xl bg-surface-2 p-3 text-sm ring-1 ring-inset ring-line">
              <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-surface-2 text-ink-2">
                <IconWrench size={14} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex justify-between gap-2">
                  <span className="font-medium">{fmtDate(r.last_balance_date)}</span>
                  <span className="tabular text-ink-2">{fmt(num(r.total_mileage), "km", 0)}</span>
                </div>
                <div className="truncate text-ink-2">{[str(r.repair_type_code), str(r.shop_name)].filter(Boolean).join(" · ") || "—"}</div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={<IconWrench />} title={t("No services recorded", "Sem revisões registadas")} />
      )}
    </Card>
  );
}

export function VehicleCard({ vehicle, admin }: { vehicle: Json; admin: boolean }) {
  const { fmt, fmtDate, t } = useI18n();
  const energy = ({ 0: t("Electric (BEV)", "Elétrico (BEV)"), 1: t("Combustion", "Combustão"), 2: t("Plug-in hybrid (DM-i)", "Híbrido plug-in (DM-i)") } as Record<number, string>)[Number(vehicle.energyType)];
  return (
    <Card title={t("Vehicle details", "Ficha do veículo")} icon={<IconCar size={16} />} className="xl:col-span-2">
      <div className="grid gap-x-8 sm:grid-cols-2">
        {str(vehicle.picMainUrl) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={String(vehicle.picMainUrl)} alt={t("Photo of the vehicle", "Fotografia do veículo")} className="mb-3 w-full rounded-xl object-contain sm:col-span-2" />
        ) : null}
        <div>
          <Row label={t("Model", "Modelo")}>{str(vehicle.outModelType) ?? str(vehicle.modelName) ?? "—"}</Row>
          <Row label={t("Brand", "Marca")}>{str(vehicle.brandName) ?? "BYD"}</Row>
          <Row label={t("Number plate", "Matrícula")}>
            <span className="private-text">{str(vehicle.autoPlate) ?? "—"}</span>
          </Row>
          <Row label={t("Type", "Tipo")}>{energy ?? "—"}</Row>
        </div>
        <div>
          <Row label={t("VIN", "VIN")}>
            <span className="private-text font-mono text-xs">{String(vehicle.vin)}</span>
          </Row>
          <Row label={t("Purchase date", "Data de compra")}>
            <span className="private-text">{fmtDate(vehicle.autoBoughtTime)}</span>
          </Row>
          {admin ? (
            <Row label={t("T-Box version", "Versão T-Box")}>
              <span className="inline-flex items-center gap-1.5">
                {str(vehicle.tboxVersion) ?? "—"} <AdminMark />
              </span>
            </Row>
          ) : null}
          <Row label={t("Odometer", "Conta-quilómetros")}>{fmt(num(vehicle.totalMileage), "km", 0)}</Row>
        </div>
      </div>
    </Card>
  );
}
