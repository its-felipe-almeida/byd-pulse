"use client";

import { useId, useState, type CSSProperties } from "react";
import { SIM_KW, clock, duration, nextPower, parsePower, simulateCharge, validPower } from "@/lib/charging/estimate";
import { fmt } from "@/lib/format";
import type { HistoryReport } from "@/lib/history/types";
import { cleanNumber } from "./number-input";
import { IconChevron, IconMinus, IconPlus } from "./icons";
import { useTick } from "./ui";

const text = (kw: number) => String(kw).replace(".", ",");

/**
 * While the car is not charging: how long it would take to 80 % and 100 % if it were plugged in now, at the power of
 * the last charge or at one typed here. All of it is calculated in the page: nothing is asked, sent or saved.
 * Hidden behind a button each time the page opens. `off` shows nothing, but keeps what was typed for when it comes back.
 */
export function ChargeSimulator({ off, soc, limitSoc, report, delay }: { off: boolean; soc: number | null; limitSoc: number | null; report: HistoryReport; delay: number }) {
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
        {open ? "Esconder estimativa" : "Estimar carga"}
        <IconChevron size={16} />
      </button>
      {soc >= limit ? (
        <p id={panel} hidden={!open} className="eta-note sim a-rise" data-testid="charge-sim">
          {soc >= 100 ? "Bateria a 100%." : `Bateria já no limite de carga do carro (${fmt(limit, "", 0)}%).`}
        </p>
      ) : (
        <Simulation id={panel} hidden={!open} now={now} soc={soc} limitSoc={limitSoc} report={report} typed={typed} setTyped={setTyped} />
      )}
    </>
  );
}

function Simulation({ id, hidden, now, soc, limitSoc, report, typed, setTyped }: { id: string; hidden: boolean; now: number; soc: number; limitSoc: number | null; report: HistoryReport; typed: string | null; setTyped: (v: string | null) => void }) {
  const last = validPower(report.lastChargeKw) ? report.lastChargeKw : null;
  const value = typed ?? (last !== null ? text(last) : "");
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
        aria-label={to === null ? (dir === 1 ? "Aumentar a potência" : "Diminuir a potência") : `${dir === 1 ? "Aumentar" : "Diminuir"} para ${text(to)} kW`}
      >
        {dir === 1 ? <IconPlus size={20} /> : <IconMinus size={20} />}
      </button>
    );
  };

  return (
    <section id={id} hidden={hidden} className="eta sim a-rise" aria-label="Estimativa se carregasses agora" data-testid="charge-sim">
      <h2 id={`${id}t`}>
        Se carregasses agora{sim ? <>, a {text(kw as number)} kW ({own ? "simulação" : "última carga"})</> : null}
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
              aria-label="Potência em kW"
              aria-invalid={kw !== null && !sim}
              aria-describedby={`${id}n`}
              value={value}
              onChange={(e) => setTyped(cleanNumber(e.target.value, 1).slice(0, 5))}
              onFocus={(e) => e.target.select()}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
          </span>
          <span aria-hidden>kW</span>
        </label>
        {step(1)}
        {last !== null && own ? (
          <button type="button" className="sim-back" onClick={() => setTyped(null)}>
            Voltar à última{"\u00a0"}carga
          </button>
        ) : null}
      </div>
      {sim ? (
        <dl>
          {sim.targets.map((t) => {
            const end = t.ms === null ? null : clock(now + t.ms, now);
            return (
              <div key={t.soc}>
                <dt>
                  {fmt(t.soc, "", 0)}%{sim.limited && t.soc !== 80 ? " (limite)" : ""}
                </dt>
                <dd className="tabular">
                  {t.ms === null ? "Atingido" : `≈ ${duration(t.ms)}`}
                  {end ? <small>{end.day ? `${end.day} às ${end.time}` : `às ${end.time}`}</small> : null}
                </dd>
              </div>
            );
          })}
        </dl>
      ) : null}
      <p id={`${id}n`}>
        {sim
          ? `Só uma estimativa, a partir de ${fmt(soc, "", 0)}% de bateria.${sim.fast ? " Em carga rápida, a parte final depende do posto e da temperatura." : ""}${report.capacitySource === "default" ? " A capacidade da bateria deste modelo não é conhecida: indica-a em Definições." : ""}`
          : kw === null
            ? "Indica a potência em kW para simular."
            : `Indica uma potência entre ${text(SIM_KW.min)} e ${SIM_KW.max} kW.`}
      </p>
    </section>
  );
}
