"use client";

import type { ReactNode } from "react";
import photo from "@/assets/backgrounds/seal-front.jpg";
import { clock } from "@/lib/charging/estimate";
import { DEMO } from "@/lib/demo";
import { BatteryCurve } from "./battery-curve";
import { IconBell, IconBolt, IconChart, IconEye, IconGear, IconLive, IconLogout, IconRefresh, IconThermo } from "./icons";
import { useI18n } from "./language";

const chip = "tabular flex h-[calc(34*var(--u))] items-center whitespace-nowrap rounded-full bg-white/18 px-[calc(14*var(--u))] text-[calc(14*var(--u))] font-medium";

/**
 * The first screen of Home on a phone, with the made-up car. Drawn and not a picture, so that it is sharp, follows the
 * language and its battery curve shows the details of each reading. Everything is sized by --u, like Home itself.
 */
export function PhoneDemo() {
  const loc = useI18n();
  const { fmt, t } = loc;
  const goals = DEMO.targets.map((g) => ({ soc: g.soc, time: g.at === null ? "—" : clock(g.at, DEMO.now, loc.lang).time }));
  const end = goals[goals.length - 1]?.time;
  const icon = (i: ReactNode) => <span className="grid h-[calc(40*var(--u))] w-[calc(40*var(--u))] place-items-center rounded-full bg-white/18 [&_svg]:h-[calc(20*var(--u))] [&_svg]:w-[calc(20*var(--u))]">{i}</span>;
  return (
    <div className="phone" role="group" aria-label={t("The Home page on a phone, with a made-up car", "A página Home num telemóvel, com um carro inventado")}>
      <div className="phone-screen" style={{ backgroundImage: `linear-gradient(180deg, rgba(4,16,24,.62), rgba(4,16,24,.42) 45%, rgba(4,16,24,.82)), url("${photo.src}")` }}>
        <div className="tabular flex h-[calc(30*var(--u))] items-center justify-between px-[calc(8*var(--u))] text-[calc(15*var(--u))] font-semibold" aria-hidden>
          {loc.time(DEMO.now)}
          <span className="absolute left-1/2 h-[calc(26*var(--u))] w-[calc(96*var(--u))] -translate-x-1/2 rounded-full bg-black" />
          <svg viewBox="0 0 26 12" className="h-[calc(12*var(--u))]" fill="none">
            <rect x=".5" y=".5" width="22" height="11" rx="3.5" stroke="#fff" strokeOpacity=".5" />
            <rect x="2" y="2" width="15" height="8" rx="2" fill="#fff" />
            <path d="M24 4v4c.9-.3 1.5-1.1 1.5-2S24.9 4.3 24 4Z" fill="#fff" fillOpacity=".5" />
          </svg>
        </div>

        <div className="mt-[calc(24*var(--u))] flex items-center justify-between">
          <div className="min-w-0">
            <p className="text-[calc(14.5*var(--u))] text-white/90">BYD Pulse</p>
            <p className="text-[calc(19*var(--u))] font-bold leading-tight">{DEMO.name}</p>
          </div>
          <div className="flex gap-[calc(8*var(--u))]" aria-hidden>
            {icon(<IconBell />)}
            {icon(<IconEye />)}
            {icon(<IconRefresh />)}
          </div>
        </div>

        <p className="mt-[calc(24*var(--u))] flex">
          <span className={chip}>{t(`Last reading at ${loc.time(DEMO.now)}`, `Última leitura às ${loc.time(DEMO.now)}`)}</span>
        </p>
        <p className="mt-[calc(16*var(--u))] text-[calc(45*var(--u))] font-medium leading-[1.14] tracking-tight">
          {t("Charging", "A carregar")}
          <br />
          {t(`until ${end}`, `até às ${end}`)}
        </p>
        <dl className="tabular mt-[calc(16*var(--u))] flex gap-[calc(34*var(--u))]">
          {goals.map((g) => (
            <div key={g.soc}>
              <dt className="text-[calc(14*var(--u))] font-medium text-white/90">{g.soc}%</dt>
              <dd className="text-[calc(27*var(--u))] font-medium leading-tight tracking-tight">≈ {g.time}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-[calc(24*var(--u))] rounded-[calc(26*var(--u))] bg-white/20 p-[calc(22*var(--u))]">
          <p className="flex items-center justify-between text-[calc(16.5*var(--u))] font-medium">
            {t("Range", "Autonomia")}
            <IconBolt size={14} aria-hidden />
          </p>
          <p className="tabular mt-[calc(8*var(--u))] text-[calc(78*var(--u))] font-medium leading-none tracking-[-0.05em]">
            {fmt(DEMO.rangeKm, "", 0)}
            <span className="ml-[calc(8*var(--u))] text-[calc(30*var(--u))] tracking-normal">km</span>
          </p>
          <div className="mt-[calc(16*var(--u))] h-[calc(8*var(--u))] overflow-hidden rounded-full bg-white/25" aria-hidden>
            <div className="h-full rounded-full bg-white" style={{ width: `${DEMO.soc}%` }} />
          </div>
          <p className="tabular mt-[calc(12*var(--u))] flex justify-between text-[calc(14.5*var(--u))] font-medium [&_svg]:h-[calc(16*var(--u))] [&_svg]:w-[calc(16*var(--u))]">
            <span>{t(`${fmt(DEMO.soc, "%", 0)} battery`, `${fmt(DEMO.soc, "%", 0)} de bateria`)}</span>
            <span className="flex items-center gap-[calc(5*var(--u))]">
              <IconBolt aria-hidden />
              {fmt(DEMO.powerKw, "kW")}
            </span>
            <span className="flex items-center gap-[calc(5*var(--u))]">
              <IconThermo aria-hidden />
              {fmt(DEMO.insideC, "°C", 0)}
            </span>
          </p>
        </div>

        <BatteryCurve report={DEMO.report} soc={DEMO.soc} readAt={DEMO.now} short />

        <div className="mt-[calc(26*var(--u))] flex h-[calc(64*var(--u))] items-center justify-around rounded-[calc(26*var(--u))] bg-white/14 px-[calc(8*var(--u))] [&_svg]:h-[calc(22*var(--u))] [&_svg]:w-[calc(22*var(--u))]" aria-hidden>
          <span className="grid h-[calc(46*var(--u))] w-[calc(62*var(--u))] place-items-center rounded-[calc(16*var(--u))] bg-white/20">
            <IconLive />
          </span>
          {[IconChart, IconBell, IconGear, IconLogout].map((Icon, i) => (
            <Icon key={i} className="opacity-75" />
          ))}
        </div>
      </div>
    </div>
  );
}
