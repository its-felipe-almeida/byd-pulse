"use client";

import { useDeferredValue, useEffect, useState } from "react";
import { track } from "@/lib/analytics/track";
import { str } from "@/lib/format";
import { Hero } from "./hero";
import { Overview } from "./home/overview";
import { nextReading, readingTime, summarize } from "./home/summary";
import { useCar } from "./home/use-car";
import { IconCar, IconRefresh, IconSearch } from "./icons";
import { InstallNotice } from "./install";
import { useI18n } from "./language";
import { LiveEvents, LiveToast } from "./live";
import { AppHeader, Footer, useAdminHint, VehicleSelect } from "./nav";
import { PrivacyToggle } from "./privacy";
import { AdminMark, Card, EmptyState } from "./ui";

export function Dashboard() {
  const loc = useI18n();
  const { t } = loc;
  const { vehicles, vin, setVin, data, report, loading, error, now, pausedUntil, paused, stale, travelling, live, toast, clearToast, load, loadVehicles, check } = useCar();

  // "All data" is for the administrator: the server decides; the hint only avoids a button that appears late.
  const adminHint = useAdminHint();
  const allData = data ? !!data.allData : adminHint;
  // The search tool opens the raw data list at the bottom with its search field focused.
  const [searches, setSearches] = useState(0);
  const search = () => {
    track("raw_data_open", { from: "search" });
    setSearches((n) => n + 1);
  };
  useEffect(() => {
    if (!searches) return;
    const box = document.getElementById("all-data");
    box?.scrollIntoView();
    box?.querySelector("input")?.focus({ preventScroll: true });
  }, [searches]);

  // Drawn in small steps after the first screen, so that a slow phone answers to touches meanwhile.
  const details = useDeferredValue(data);

  const noCars = vehicles !== null && !vehicles.length;
  const vehicle = data?.vehicle ?? vehicles?.find((v) => v.vin === vin) ?? null;
  const { time } = loc;
  const name = str(vehicle?.autoAlias) ?? str(vehicle?.outModelType) ?? str(vehicle?.modelName) ?? t("My car", "O meu carro");
  const model = str(vehicle?.outModelType) ?? str(vehicle?.modelName);
  const plate = str(vehicle?.autoPlate);

  return (
    <>
      <AppHeader
        current="live"
        hello={
          plate ? (
            <>
              BYD Pulse · <span className="private-text inline-block">{plate}</span>
            </>
          ) : (
            ["BYD Pulse", model !== name ? model : null].filter(Boolean).join(" · ")
          )
        }
        title={vehicle ? name : t("Your car", "O teu carro")}
      >
        <VehicleSelect vehicles={vehicles} vin={vin} onChange={setVin} />
        {allData ? (
          <button onClick={search} disabled={!data} className="tool disabled:opacity-60" title={t("Search all data", "Pesquisar em todos os dados")} aria-label={t("Search all data", "Pesquisar em todos os dados")}>
            <IconSearch size={21} />
            <AdminMark corner />
          </button>
        ) : null}
        <LiveEvents events={live.events} status={live.status} backlogMax={live.backlogMax} />
        <PrivacyToggle />
        <button
          onClick={() => load(true, true)}
          disabled={loading || !vin || paused}
          title={
            paused
              ? t(`BYD login is paused until ${time(pausedUntil ?? 0)}`, `O login na BYD está em pausa até às ${time(pausedUntil ?? 0)}`)
              : stale
                ? t("The last check is more than 10 minutes old. Press to ask the car for new data.", "A última verificação tem mais de 10 minutos. Carrega para pedir dados novos ao carro.")
                : t("Refresh: asks the car for new data. Each refresh wakes the car up.", "Atualizar: pede dados novos ao carro. Cada atualização acorda o carro.")
          }
          aria-label={loading ? t("Contacting the car", "A contactar o carro") : stale ? t("Refresh: the last check is more than 10 minutes old", "Atualizar: a última verificação tem mais de 10 minutos") : t("Refresh", "Atualizar")}
          className={`tool disabled:cursor-not-allowed ${stale ? "tool-stale" : ""}`}
        >
          <IconRefresh size={21} className={loading ? "animate-spin" : ""} />
        </button>
      </AppHeader>

      {noCars ? null : (
        <Hero
          data={data}
          summary={summarize(data?.realtime ?? null, loc)}
          loading={loading}
          reading={data ? readingTime(data, loc) : null}
          report={report}
          next={report ? nextReading(report.collector.next, now, loc) : null}
          onCheck={check}
          travelling={travelling || report?.collector.next.state === "travel"}
          error={error}
          onRetry={() => (vin ? load(false) : loadVehicles())}
        />
      )}

      <main id="details" className={`page details mx-auto w-full max-w-7xl flex-1 px-4 pb-6 sm:px-6 desk:max-w-none ${noCars ? "page-top pt-8" : "pt-6"}`}>
        {noCars ? (
          <Card>
            <EmptyState icon={<IconCar />} title={t("No vehicle in this account", "Nenhum veículo nesta conta")}>
              {t("Check that you signed in with the same e-mail as in the BYD app and that the car appears there.", "Confirma que entraste com o mesmo e-mail da app da BYD e que o carro aparece lá.")}
            </EmptyState>
          </Card>
        ) : null}
        {details ? <Overview data={details} searches={searches} /> : null}
      </main>
      <InstallNotice />
      <Footer />
      <LiveToast ev={toast} onDone={clearToast} />
    </>
  );
}
