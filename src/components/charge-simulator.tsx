"use client";

import { useId, useState, type CSSProperties } from "react";
import { SIM_KW, clock, duration, nextPower, parsePower, simulateCharge, validPower } from "@/lib/charging/estimate";
import type { HistoryReport } from "@/lib/history/types";
import { cleanNumber } from "./number-input";
import { IconChevron, IconMinus, IconPlus } from "./icons";
import { useTick } from "./ui";
import { useI18n } from "./language";

/**
 * While the car is not charging: how long it would take to 80 % and 100 % if it were plugged in now, at the power of
 * the last charge or at one typed here. All of it is calculated in the page: nothing is asked, sent or saved.
 * Hidden behind a button each time the page opens. `off` shows nothing, but keeps what was typed for when it comes back.
 */
export function ChargeSimulator({ off, soc, limitSoc, report, delay }: { off: boolean; soc: number | null; limitSoc: number | null; report: HistoryReport; delay: number }) {
  const { fmt, t } = useI18n();
  const id = useId();
  const now = useTick(); // 0 until the page is running: no time is shown before that
  const [open, setOpen] = useState(false);
  /** What was typed; null follows the last charge, also when a newer one arrives. */
  const [typed, setTyped] = useState<string | null>(null);
  if (off || soc === null || soc < 0 || soc > 100 || !now) return null;

  const limit = limitSoc !== null && limitSoc > 0 && limitSoc < 100 ? limitSoc : 100;
  const panel = `${id}p`;
  return (
    <>
      <button type="button" className="chip sim-toggle a-rise" style={{ "--d": `${delay}s` } as CSSProperties} aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)} data-testid="charge-sim-toggle">
        {open ? t("Hide estimate", "Esconder estimativa") : t("Estimate charge", "Estimar carga")}
        <IconChevron size={16} />
      </button>
      {soc >= limit ? (
        <p id={panel} hidden={!open} className="eta-note sim a-rise" data-testid="charge-sim">
          {soc >= 100 ? t("Battery at 100%.", "Bateria a 100%.") : t(`Battery already at the car's charge limit (${fmt(limit, "", 0)}%).`, `Bateria já no limite de carga do carro (${fmt(limit, "", 0)}%).`)}
        </p>
      ) : (
        <Simulation id={panel} hidden={!open} now={now} soc={soc} limitSoc={limitSoc} report={report} typed={typed} setTyped={setTyped} />
      )}
    </>
  );
}

function Simulation({ id, hidden, now, soc, limitSoc, report, typed, setTyped }: { id: string; hidden: boolean; now: number; soc: number; limitSoc: number | null; report: HistoryReport; typed: string | null; setTyped: (v: string | null) => void }) {
  const loc = useI18n();
  const { fmt, t } = loc;
  const last = validPower(report.lastChargeKw) ? report.lastChargeKw : null;
  const text = (kw: number) => String(kw).replace(".", loc.decimal);
  // What was typed is shown with this language's separator, also after changing it.
  const value = typed !== null ? cleanNumber(typed, 1, loc.decimal) : (last !== null ? text(last) : "");
  const kw = parsePower(value);
  const sim = simulateCharge({ soc, powerKw: kw, capacityKwh: report.capacityKwh, limitSoc });
  const own = kw === null || kw !== last;
  const step = (dir: 1 | -1) => {
    const to = nextPower(kw, dir);
    return (
      <button
        type="button"
        disabled={to === null}
        onClick={() => to !== null && setTyped(text(to))}
        aria-label={to === null ? (dir === 1 ? t("Increase the power", "Aumentar a potência") : t("Reduce the power", "Diminuir a potência")) : dir === 1 ? t(`Increase to ${text(to)} kW`, `Aumentar para ${text(to)} kW`) : t(`Reduce to ${text(to)} kW`, `Diminuir para ${text(to)} kW`)}
      >
        {dir === 1 ? <IconPlus size={20} /> : <IconMinus size={20} />}
      </button>
    );
  };

  return (
    <section id={id} hidden={hidden} className="eta sim a-rise" aria-label={t("Estimate if you charged now", "Estimativa se carregasses agora")} data-testid="charge-sim">
      <h2 id={`${id}t`}>
        {t("If you charged now", "Se carregasses agora")}
        {sim ? (own ? t(`, at ${text(kw as number)} kW (simulation)`, `, a ${text(kw as number)} kW (simulação)`) : t(`, at ${text(kw as number)} kW (last charge)`, `, a ${text(kw as number)} kW (última carga)`)) : null}
      </h2>
      <div className="sim-power">
        {step(-1)}
        <label>
          {/* The field is as wide as its text, so that number and unit are centred together. */}
          <span className="sim-value" data-value={value || "0"}>
            <input
              type="text"
              inputMode="decimal"
              enterKeyHint="done"
              autoComplete="off"
              size={1}
              placeholder="0"
              aria-label={t("Power in kW", "Potência em kW")}
              aria-invalid={kw !== null && !sim}
              aria-describedby={`${id}n`}
              value={value}
              onChange={(e) => setTyped(cleanNumber(e.target.value, 1, loc.decimal).slice(0, 5))}
              onFocus={(e) => e.target.select()}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
          </span>
          <span aria-hidden>kW</span>
        </label>
        {step(1)}
        {last !== null && own ? (
          <button type="button" className="sim-back" onClick={() => setTyped(null)}>
            {t("Back to the last\u00a0charge", "Voltar à última\u00a0carga")}
          </button>
        ) : null}
      </div>
      {sim ? (
        <dl>
          {sim.targets.map((goal) => {
            const end = goal.ms === null ? null : clock(now + goal.ms, now, loc.lang);
            return (
              <div key={goal.soc}>
                <dt>
                  {fmt(goal.soc, "", 0)}%{sim.limited && goal.soc !== 80 ? t(" (limit)", " (limite)") : ""}
                </dt>
                <dd className="tabular">
                  {goal.ms === null ? t("Reached", "Atingido") : `≈ ${duration(goal.ms)}`}
                  {end ? <small>{end.day ? t(`${end.day} at ${end.time}`, `${end.day} às ${end.time}`) : t(`at ${end.time}`, `às ${end.time}`)}</small> : null}
                </dd>
              </div>
            );
          })}
        </dl>
      ) : null}
      <p id={`${id}n`}>
        {sim
          ? [
              t(`Only an estimate, starting from ${fmt(soc, "", 0)}% battery.`, `Só uma estimativa, a partir de ${fmt(soc, "", 0)}% de bateria.`),
              sim.fast ? t("In fast charging, the last part depends on the charger and the temperature.", "Em carga rápida, a parte final depende do posto e da temperatura.") : null,
              report.capacitySource === "default" ? t("The battery capacity of this model isn't known: enter it in Settings.", "A capacidade da bateria deste modelo não é conhecida: indica-a em Definições.") : null,
            ]
              .filter(Boolean)
              .join(" ")
          : kw === null
            ? t("Enter the power in kW to simulate.", "Indica a potência em kW para simular.")
            : t(`Enter a power between ${text(SIM_KW.min)} and ${SIM_KW.max} kW.`, `Indica uma potência entre ${text(SIM_KW.min)} e ${SIM_KW.max} kW.`)}
      </p>
    </section>
  );
}
