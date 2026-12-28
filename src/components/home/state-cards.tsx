"use client";

import type { Json } from "@/lib/byd/types";
import { bydMinutesLeft, cablePlugged, CHARGE_LABEL, chargeStatus, num, str, tireUnit, toDate } from "@/lib/format";
import type { Said } from "@/lib/i18n/message";
import { IconAlert, IconBell, IconCheck, IconFan, IconLock, IconPlug, IconShield, IconThermo, IconTire, IconUnlock } from "../icons";
import { useI18n } from "../language";
import { AdminMark, Card, EmptyState, Pill, Row, Stat } from "../ui";
import { DOORS, isDoorState, isLockState, isOff, isWindowState, LOCKED, OPEN_DOOR, OPEN_WINDOW, SYSTEMS, UNLOCKED, WINDOWS } from "./codes";

export function SecurityCard({ rt }: { rt: Json | null }) {
  const loc = useI18n();
  const { t } = loc;
  const locks = DOORS.map(([, , l]) => rt?.[l]).filter(isLockState);
  const allLocked = locks.length > 0 && locks.every((l) => l === LOCKED);
  const trunk = rt?.backCover ?? rt?.trunkLid;
  const hood = rt?.forehold;
  const sentryLabel = loc.sentry(rt?.sentryStatus);
  const windows = WINDOWS.map(([label, k]) => ({ label, state: rt?.[k] })).filter((w) => isWindowState(w.state));
  const openWindows = windows.filter((w) => w.state === OPEN_WINDOW);
  return (
    <Card
      title={t("Doors and locks", "Portas e fechos")}
      icon={allLocked ? <IconLock size={16} /> : <IconUnlock size={16} />}
      action={locks.length ? allLocked ? <Pill tone="good">{t("Locked", "Trancado")}</Pill> : <Pill tone="warning">{t("Unlocked", "Destrancado")}</Pill> : null}
    >
      <div className="mb-3 grid grid-cols-2 gap-2">
        {DOORS.map(([label, d, l]) => {
          const door = loc.door(rt?.[d]);
          const lock = rt?.[l];
          const bad = rt?.[d] === OPEN_DOOR || lock === UNLOCKED;
          return (
            <div key={d} className={`rounded-xl p-3 ring-1 ring-inset ${bad ? "bg-warning/10 ring-warning/30" : "bg-surface-2 ring-line"}`}>
              <div className="text-xs text-ink-2">{t(label)}</div>
              <div className="mt-1 flex items-center gap-1.5 text-sm font-medium">
                {lock === UNLOCKED ? <IconUnlock size={14} className="text-warning" /> : lock === LOCKED ? <IconLock size={14} className="text-good" /> : null}
                {door ?? "—"}
              </div>
            </div>
          );
        })}
      </div>
      <Row label={t("Boot", "Porta-bagagens")}>
        <Pill tone={trunk === OPEN_DOOR ? "warning" : isDoorState(trunk) ? "good" : "neutral"}>{loc.door(trunk) ?? "—"}</Pill>
      </Row>
      <Row label={t("Bonnet", "Capô")}>
        <Pill tone={hood === OPEN_DOOR ? "warning" : isDoorState(hood) ? "good" : "neutral"}>{loc.door(hood) ?? "—"}</Pill>
      </Row>
      {windows.length ? (
        <Row label={t("Windows", "Vidros")}>
          {openWindows.length ? (
            <Pill tone="warning">{t("Open:", "Aberto:")} {openWindows.map((w) => t(w.label)).join(", ")}</Pill>
          ) : (
            <Pill tone="good">{t("All closed", "Todos fechados")}</Pill>
          )}
        </Row>
      ) : null}
      {sentryLabel ? (
        <Row label={t("Sentry mode", "Modo sentinela")}>
          <Pill tone={num(rt?.sentryStatus) === 2 ? "accent" : "neutral"}>{sentryLabel}</Pill>
        </Row>
      ) : null}
    </Card>
  );
}

function Tire({ label, x, unit, align }: { label: string; x: { v: number | null; warn: boolean }; unit: string; align: "left" | "right" }) {
  const { fmt, t } = useI18n();
  return (
    <div className={`rounded-xl p-3 ring-1 ring-inset ${x.warn ? "bg-warning/10 ring-warning/40" : "bg-surface-2 ring-line"} ${align === "right" ? "text-right" : ""}`}>
      <div className="text-xs text-ink-2">{label}</div>
      <div className="tabular mt-0.5 text-2xl font-semibold tracking-tight">
        {fmt(x.v, "", unit === "bar" ? 1 : 0)}
        <span className="ml-1 text-xs font-medium text-ink-2">{unit}</span>
      </div>
      {x.warn ? (
        <div className={`mt-0.5 flex items-center gap-1 text-xs font-medium text-warning ${align === "right" ? "justify-end" : ""}`}>
          <IconAlert size={12} /> {t("Check", "Verificar")}
        </div>
      ) : null}
    </div>
  );
}

function CarTop() {
  return (
    <svg viewBox="0 0 60 120" className="h-full max-h-44 w-14" aria-hidden>
      <rect x="6" y="4" width="48" height="112" rx="20" fill="var(--surface-2)" stroke="var(--border-strong)" strokeWidth="1.5" />
      <path d="M13 34 Q30 26 47 34 L44 50 Q30 46 16 50 Z" fill="var(--surface-3)" />
      <path d="M16 86 Q30 90 44 86 L46 98 Q30 104 14 98 Z" fill="var(--surface-3)" />
      <rect x="1" y="20" width="6" height="16" rx="2" fill="var(--text-tertiary)" />
      <rect x="53" y="20" width="6" height="16" rx="2" fill="var(--text-tertiary)" />
      <rect x="1" y="82" width="6" height="16" rx="2" fill="var(--text-tertiary)" />
      <rect x="53" y="82" width="6" height="16" rx="2" fill="var(--text-tertiary)" />
    </svg>
  );
}

export function TiresCard({ rt }: { rt: Json | null }) {
  const { t } = useI18n();
  const unit = tireUnit(rt?.tirePressUnit);
  const tire = (k: string, status: string) => {
    const v = num(rt?.[k]);
    const s = num(rt?.[status], { negativeIsNull: true });
    return { v: v && v > 0 ? v : null, warn: s !== null && s > 0 };
  };
  const tires = {
    lf: tire("leftFrontTirepressure", "leftFrontTireStatus"),
    rf: tire("rightFrontTirepressure", "rightFrontTireStatus"),
    lr: tire("leftRearTirepressure", "leftRearTireStatus"),
    rr: tire("rightRearTirepressure", "rightRearTireStatus"),
  };
  const system = num(rt?.tirepressureSystem, { negativeIsNull: true });
  const leak = num(rt?.rapidTireLeak, { negativeIsNull: true });
  return (
    <Card
      title={t("Tyres", "Pneus")}
      icon={<IconTire size={16} />}
      action={system === null ? null : system > 0 || (leak ?? 0) > 0 ? <Pill tone="warning">{t("TPMS alert", "Alerta TPMS")}</Pill> : <Pill tone="good">{t("Normal", "Normal")}</Pill>}
    >
      <div className="grid flex-1 grid-cols-[1fr_auto_1fr] items-center gap-x-4 gap-y-3">
        <Tire label={t("Front left", "Frente esq.")} x={tires.lf} unit={unit} align="left" />
        <div className="row-span-2 flex h-full items-center justify-center">
          <CarTop />
        </div>
        <Tire label={t("Front right", "Frente dir.")} x={tires.rf} unit={unit} align="right" />
        <Tire label={t("Rear left", "Trás esq.")} x={tires.lr} unit={unit} align="left" />
        <Tire label={t("Rear right", "Trás dir.")} x={tires.rr} unit={unit} align="right" />
      </div>
    </Card>
  );
}

export function ClimateCard({ rt }: { rt: Json | null }) {
  const loc = useI18n();
  const { fmt, t } = loc;
  const inside = num(rt?.tempInCar);
  const set = num(rt?.mainSettingTempNew);
  const ac = num(rt?.airRunState);
  const seats: [string, string, string][] = [
    [t("Driver's seat", "Banco do condutor"), "mainSeatHeatState", "mainSeatVentilationState"],
    [t("Passenger's seat", "Banco do passageiro"), "copilotSeatHeatState", "copilotSeatVentilationState"],
    [t("Rear left seat", "Banco traseiro esq."), "lrSeatHeatState", "lrSeatVentilationState"],
    [t("Rear right seat", "Banco traseiro dir."), "rrSeatHeatState", "rrSeatVentilationState"],
  ];
  const wheelState = rt?.stearingWheelHeatState ?? rt?.steeringWheelHeatState;
  const wheel = loc.steeringHeat(wheelState);
  return (
    <Card
      title={t("Climate", "Climatização")}
      icon={<IconFan size={16} />}
      action={ac === 1 ? <Pill tone="good">{t("A/C on", "A/C ligado")}</Pill> : ac === 2 ? <Pill tone="neutral">{t("A/C off", "A/C desligado")}</Pill> : null}
    >
      <div className="mb-3 grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-surface-2 p-3 ring-1 ring-inset ring-line">
          <Stat icon={<IconThermo size={14} />} label={t("Cabin", "Interior")} value={fmt(inside, "", 0)} unit="°C" size="lg" />
        </div>
        <div className="rounded-xl bg-surface-2 p-3 ring-1 ring-inset ring-line">
          <Stat icon={<IconFan size={14} />} label={t("Set to", "Definida")} value={fmt(set, "", 0)} unit="°C" size="lg" />
        </div>
      </div>
      {seats.map(([label, h, v]) => {
        const heat = loc.seatLevel(rt?.[h]);
        const vent = loc.seatLevel(rt?.[v]);
        if (!heat && !vent) return null;
        const on = [
          heat && !isOff(rt?.[h]) ? t(`Heating ${heat.toLowerCase()}`, `Aquecimento ${heat.toLowerCase()}`) : null,
          vent && !isOff(rt?.[v]) ? t(`Ventilation ${vent.toLowerCase()}`, `Ventilação ${vent.toLowerCase()}`) : null,
        ].filter(Boolean);
        return (
          <Row key={h} label={label}>
            {on.length ? on.join(" · ") : <span className="text-ink-2">{t("Off", "Desligado")}</span>}
          </Row>
        );
      })}
      {wheel ? <Row label={t("Heated steering wheel", "Volante aquecido")}>{isOff(wheelState) ? <span className="text-ink-2">{wheel}</span> : wheel}</Row> : null}
    </Card>
  );
}

export function SystemsCard({ rt, admin }: { rt: Json | null; admin: boolean }) {
  const { t } = useI18n();
  const epb = num(rt?.epb);
  const items = SYSTEMS.map(([label, k]) => ({ label: t(label), v: num(rt?.[k], { negativeIsNull: true }) })).filter((i) => i.v !== null);
  const alerts = items.filter((i) => i.v !== 0);
  return (
    <Card
      title={t("Systems and alerts", "Sistemas e alertas")}
      icon={<IconShield size={16} />}
      action={items.length ? alerts.length ? <Pill tone="critical">{t(alerts.length === 1 ? "1 alert" : `${alerts.length} alerts`, `${alerts.length} com alerta`)}</Pill> : <Pill tone="good">{t("All OK", "Tudo OK")}</Pill> : null}
    >
      {items.length ? (
        <ul className="grid gap-x-4 sm:grid-cols-1">
          {[...alerts, ...items.filter((i) => i.v === 0)].map((i) => (
            <li key={i.label} className="flex min-h-10 items-center justify-between gap-3 border-b border-line py-1.5 text-sm last:border-b-0">
              <span className="flex items-center gap-2.5 text-ink-2">
                {i.v === 0 ? (
                  <span className="grid h-5 w-5 place-items-center rounded-full bg-good/15 text-good">
                    <IconCheck size={12} strokeWidth={2.5} />
                  </span>
                ) : (
                  <span className="grid h-5 w-5 place-items-center rounded-full bg-critical/15 text-critical">
                    <IconAlert size={12} strokeWidth={2.25} />
                  </span>
                )}
                <span className={i.v === 0 ? "" : "font-medium text-ink"}>{i.label}</span>
              </span>
              <span className={`text-xs font-medium ${i.v === 0 ? "text-ink-3" : "text-critical"}`}>{i.v === 0 ? "OK" : admin ? <span className="inline-flex items-center gap-1.5">{t(`Alert (${i.v})`, `Alerta (${i.v})`)} <AdminMark /></span> : t("Alert", "Alerta")}</span>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={<IconShield />} title={t("No diagnostic data", "Sem dados de diagnóstico")} />
      )}
      {epb !== null && epb >= 0 ? <Row label={t("Parking brake", "Travão de estacionamento")}>{epb === 1 ? t("Engaged", "Engatado") : t("Released", "Solto")}</Row> : null}
      {num(rt?.batteryHeatState) ? <Row label={t("Battery heating", "Aquecimento da bateria")}>{t("On", "Ligado")}</Row> : null}
      {num(rt?.upgradeStatus, { negativeIsNull: true }) ? <Row label={t("Software update", "Atualização de software")}>{t("In progress", "Em curso")}</Row> : null}
    </Card>
  );
}

export function ChargingCard({ ch, rt, error }: { ch: Json | null; rt: Json | null; error?: Said }) {
  const { fmt, fmtDate, t } = useI18n();
  const status = chargeStatus(rt, ch);
  const bookingOn = num(rt?.bookingChargeState) === 1;
  const startH = num(rt?.bookingChargingHour ?? rt?.chargeStartTimeHour, { negativeIsNull: true });
  const startM = num(rt?.bookingChargingMinute ?? rt?.chargeStartTimeMin, { negativeIsNull: true });
  const plugged = cablePlugged(rt, ch);
  const left = bydMinutesLeft(rt, ch);
  return (
    <Card
      title={t("Charging", "Carregamento")}
      icon={<IconPlug size={16} />}
      error={error}
      action={<Pill tone={status === "charging" ? "good" : "neutral"}>{t(CHARGE_LABEL[status])}</Pill>}
    >
      <Row label={t("Cable", "Cabo")}>{plugged === true ? t("On", "Ligado") : plugged === false ? t("Off", "Desligado") : "—"}</Row>
      <Row label={t("Battery (charging module)", "Bateria (módulo de carga)")}>{fmt(num(ch?.soc, { negativeIsNull: true }), "%")}</Row>
      <Row label={t("Time to full charge (BYD)", "Tempo até carga completa (BYD)")}>
        {status === "charging" && left !== null ? `${Math.floor(left / 60)} h ${String(left % 60).padStart(2, "0")} min` : "—"}
      </Row>
      <Row label={t("Scheduled charge", "Carga agendada")}>
        {bookingOn && startH !== null ? t(`At ${String(startH).padStart(2, "0")}:${String(startM ?? 0).padStart(2, "0")}`, `Às ${String(startH).padStart(2, "0")}:${String(startM ?? 0).padStart(2, "0")}`) : t("No", "Não")}
      </Row>
      <Row label={t("Updated", "Atualizado")}>{fmtDate(ch?.updateTime ?? ch?.time)}</Row>
    </Card>
  );
}

export function NotificationsCard({ items, error }: { items: Json[] | null; error?: Said }) {
  const { t, timeAgo } = useI18n();
  const sorted = [...(items ?? [])].sort((a, b) => (toDate(b.pushTime)?.getTime() ?? 0) - (toDate(a.pushTime)?.getTime() ?? 0));
  return (
    <Card title={t("Recent events", "Eventos recentes")} icon={<IconBell size={16} />} subtitle={t("Unread messages from the BYD app", "Mensagens por ler da app BYD")} error={error}>
      {sorted.length ? (
        <ol className="scroll-thin relative max-h-80 space-y-4 overflow-auto pl-5 before:absolute before:bottom-2 before:left-[5px] before:top-2 before:w-px before:bg-line">
          {sorted.map((m, i) => (
            <li key={String(m.pushId ?? m.messageId ?? i)} className="relative text-sm">
              <span className={`absolute -left-5 top-1.5 h-[11px] w-[11px] rounded-full border-2 border-[#24343d] ${i === 0 ? "bg-accent" : "bg-surface-3"}`} />
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium">{str(m.title ?? m.messageTitle) ?? t("Message", "Mensagem")}</span>
                <span className="tabular shrink-0 text-xs text-ink-3">{timeAgo(m.pushTime)}</span>
              </div>
              <div className="mt-0.5 text-ink-2">{str(m.content ?? m.messageContent) ?? ""}</div>
            </li>
          ))}
        </ol>
      ) : (
        <EmptyState icon={<IconBell />} title={t("No unread messages", "Sem mensagens por ler")}>
          {t("Messages already opened in the phone's app don't appear here.", "As mensagens já abertas na app do telemóvel não aparecem aqui.")}
        </EmptyState>
      )}
    </Card>
  );
}
