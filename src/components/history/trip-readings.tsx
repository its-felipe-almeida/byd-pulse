"use client";

import { useEffect, useState } from "react";
import { track } from "@/lib/analytics/track";
import type { Snapshot, Trip } from "@/lib/history/types";
import { problem } from "@/lib/i18n";
import { pair, type Pair } from "@/lib/i18n/lang";
import type { Said } from "@/lib/i18n/message";
import { IconChevron } from "../icons";
import { useI18n } from "../language";
import { AdminMark, Notice, Skeleton } from "../ui";

const SRC_LABEL: Record<string, Pair> = { poll: pair("Check", "Consulta"), mqtt: pair("BYD notice", "Aviso BYD"), manual: pair("Refresh", "Atualizar") };

/** The readings behind one trip, with BYD's raw replies: a diagnostic, only for the administrator. Loaded when opened. */
export function TripReadings({ vin, trip }: { vin: string; trip: Trip }) {
  const { fmt, say, t, time } = useI18n();
  const [data, setData] = useState<Snapshot[] | null>(null);
  const [error, setError] = useState<Said | null>(null);
  const [rawOpen, setRawOpen] = useState<Set<number>>(new Set());
  const [allJson, setAllJson] = useState(false);
  useEffect(() => {
    let off = false;
    fetch(`/api/history/${encodeURIComponent(vin)}/readings?from=${trip.start}&to=${trip.end}`)
      .then((r) => r.json())
      .then((j: { readings?: Snapshot[]; error?: Said }) => {
        if (off) return;
        if (j.error) setError(j.error);
        else setData(j.readings ?? []);
      })
      .catch((e: Error) => !off && setError(problem(e)));
    return () => {
      off = true;
    };
  }, [vin, trip.start, trip.end]);

  if (error) return <Notice tone="critical">{t("The readings couldn't be loaded:", "Não foi possível carregar as leituras:")} {say(error)}</Notice>;
  if (!data) return <Skeleton className="h-24 w-full" />;
  if (!data.length) return <p className="text-xs text-ink-2">{t("No readings stored for this trip.", "Sem leituras guardadas para esta viagem.")}</p>;
  const toggleRaw = (at: number) =>
    setRawOpen((o) => {
      const n = new Set(o);
      if (n.has(at)) n.delete(at);
      else n.add(at);
      return n;
    });
  const json = JSON.stringify(
    data.map((r) => ({ t: new Date(r.t).toISOString(), byd: r.raw ?? null })),
    null,
    2,
  );
  const place = (p: { lat: number; lon: number } | null, approx: boolean | undefined, note: string) =>
    p ? (
      <>
        <span className="private-text font-mono text-[11px] text-ink-2">
          {p.lat.toFixed(5)}, {p.lon.toFixed(5)}
        </span>
        {approx ? <span className="text-ink-3"> ≈ {note}</span> : null}
      </>
    ) : (
      <span className="text-ink-3">{t("no position stored", "sem posição guardada")}</span>
    );
  return (
    <div className="rounded-xl border border-line bg-surface-1">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <span className="text-xs font-semibold text-ink">
          {data.length === 1 ? t("1 reading of this trip", "1 leitura desta viagem") : t(`${data.length} readings of this trip`, `${data.length} leituras desta viagem`)}
        </span>
          <div className="flex items-center gap-3 text-xs">
            <AdminMark />
            <button
              onClick={() => {
                if (!allJson) track("trip_json_open");
                setAllJson(!allJson);
              }}
              className="font-semibold text-accent hover:underline pointer-coarse:py-2">
              {allJson ? t("See as a table", "Ver como tabela") : t("See all as JSON", "Ver tudo em JSON")}
            </button>
            <button
              onClick={() => {
                track("trip_json_copy");
                void navigator.clipboard?.writeText(json);
              }}
              className="font-semibold text-accent hover:underline pointer-coarse:py-2">
              {t("Copy JSON", "Copiar JSON")}
            </button>
          </div>
      </div>
      <dl className="grid gap-1 border-b border-line px-4 py-2.5 text-xs sm:grid-cols-2">
        <div className="flex flex-wrap items-center gap-x-2">
          <dt className="inline-flex items-center gap-1.5 font-medium text-ink">
            <span className="h-2 w-2 rounded-full bg-good" /> {t("Start", "Origem")}
          </dt>
          <dd>{place(trip.from, trip.fromApprox, t("previous reading, same odometer", "leitura anterior, mesmo conta-km"))}</dd>
        </div>
        <div className="flex flex-wrap items-center gap-x-2">
          <dt className="inline-flex items-center gap-1.5 font-medium text-ink">
            <span className="h-2 w-2 rounded-full bg-critical" /> {t("Destination", "Destino")}
          </dt>
          <dd>{place(trip.to, trip.toApprox, t("next reading, already parked", "leitura seguinte, já estacionado"))}</dd>
        </div>
      </dl>
      {allJson ? (
        <pre className="scroll-thin max-h-96 overflow-auto px-4 py-3 font-mono text-[11px] leading-relaxed text-ink-2">{json}</pre>
      ) : (
        <ul className="divide-y divide-line">
          {data.map((r) => (
            <li key={r.t} className="px-4 py-2">
              <div className="tabular flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                <span className="w-12 font-medium text-ink">{time(r.t)}</span>
                <span className="w-20 text-ink-2">{SRC_LABEL[r.src] ? t(SRC_LABEL[r.src]) : r.src}</span>
                <span className="text-ink-2">
                  {fmt(r.soc, "%", 0)} · {fmt(r.odoKm, "km")} · {fmt(r.speed, "km/h", 0)}
                </span>
                <span className="font-mono text-[11px] text-ink-3">{r.lat != null && r.lon != null ? `${r.lat.toFixed(4)}, ${r.lon.toFixed(4)}` : t("no GPS", "sem GPS")}</span>
                {r.raw ? (
                  <button onClick={() => toggleRaw(r.t)} aria-expanded={rawOpen.has(r.t)} className="ml-auto inline-flex items-center gap-1 font-semibold text-accent hover:underline pointer-coarse:py-2">
                    <IconChevron size={12} className={`transition ${rawOpen.has(r.t) ? "rotate-180" : ""}`} /> {t("BYD's JSON", "JSON da BYD")} <AdminMark />
                  </button>
                ) : (
                  <span className="ml-auto text-ink-3">{t("no reply stored", "sem resposta guardada")}</span>
                )}
              </div>
              {rawOpen.has(r.t) && r.raw ? (
                <pre className="scroll-thin mt-2 max-h-80 overflow-auto rounded-lg bg-surface-2 p-3 font-mono text-[11px] leading-relaxed text-ink-2">
                  {JSON.stringify(r.raw, null, 2)}
                </pre>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {data.some((r) => !r.raw) ? (
        <p className="border-t border-line px-4 py-2 text-[11px] text-ink-3">
          {t("BYD's full reply is stored with every reading from now on. Older readings only have it when it was kept in the event log.", "A resposta completa da BYD é guardada em cada leitura a partir de agora. Leituras mais antigas só a têm quando ficou no registo de eventos.")}
        </p>
      ) : null}
    </div>
  );
}
