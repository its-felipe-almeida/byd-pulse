import { startTransition, useCallback, useEffect, useRef, useState } from "react";
import { track } from "@/lib/analytics/track";
import type { Json } from "@/lib/byd/types";
import type { HistoryReport } from "@/lib/history/types";
import { i18n, problem } from "@/lib/i18n";
import { pair } from "@/lib/i18n/lang";
import { Failure, type Said } from "@/lib/i18n/message";
import type { LiveEvent } from "@/lib/live/types";
import { TRAVEL_NOTE } from "@/lib/settings/schema";
import { announceRead, applyPatch, useLive } from "../live";
import { appOpenInfo } from "../nav";
import { useTick } from "../ui";
import { ANSWER_MS, getJson, type OverviewResponse, READ_MS, type VehiclesResponse } from "./requests";

/** A browser reload reads the car again only if the last reading is at least this old. */
const RELOAD_READ_MS = 10 * 60_000;

// Home decides once per page load whether to read the car; coming back to Home inside the app never does.
let openDecided = false;

/** When an open page looks at the server's copy, counted from the time of an automatic reading. */
const LOOK_AFTER_MS = [20_000, 40_000, 70_000, 110_000, 185_000];

/**
 * The car on Home: its data, when to ask it for more, and what arrives while the page is open. Every rule about
 * waking the car up from a page is here; the page only draws what this returns.
 */
export function useCar() {
  const [vehicles, setVehicles] = useState<Json[] | null>(null);
  const [vin, setVin] = useState<string | null>(null);
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Said | null>(null);
  const [report, setReport] = useState<HistoryReport | null>(null);
  const [reportKey, setReportKey] = useState(0);
  const [pausedUntil, setPausedUntil] = useState<number | null>(null);
  /** Travel Mode: only the Refresh button reads the car. The server refuses anything else. */
  const [travelling, setTravelling] = useState(false);
  const now = useTick();
  const paused = pausedUntil !== null && pausedUntil > now;
  // Measured from the dashboard's last check, not the car's own time (a sleeping car keeps an old one).
  const lastCheck = data ? Math.max(data.readAt ?? data.fetchedAt, data.liveAt ?? 0) : null;
  const stale = now > 0 && !loading && !paused && !travelling && lastCheck !== null && now - lastCheck >= RELOAD_READ_MS;

  const loadVehicles = useCallback(() => {
    setError(null);
    getJson<VehiclesResponse>("/api/vehicles")
      .then((res) => {
        if (res.error) throw new Failure(res.error);
        setVehicles(res.vehicles);
        setPausedUntil(res.loginPausedUntil ?? null);
        setTravelling(res.travelMode ?? false);
        const preferred = res.vehicles.find((v) => v.defaultCar) ?? res.vehicles[0];
        setVin(preferred ? String(preferred.vin) : null);
      })
      .catch((e: Error) => {
        track("load_error", { page: "home" });
        setError(problem(e));
      });
  }, []);

  useEffect(() => {
    // Initial vehicle list; the fetch updates state when it resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadVehicles();
  }, [loadVehicles]);

  /**
   * While this page reads the car, the server's own events about that reading
   * (refresh, history, GPS) are not followed by extra requests: the answer
   * already has the data, and the history is read once when it arrives.
   */
  const ownRead = useRef(false);
  const reading = useRef(false);
  const load = useCallback(
    async (force: boolean, manual = false) => {
      if (!vin) return;
      ownRead.current = true;
      reading.current = true;
      setLoading(true);
      setError(null);
      const trigger = manual ? "manual" : "auto";
      try {
        const res = (await (await fetch(`/api/vehicles/${encodeURIComponent(vin)}${force ? `?refresh=1${manual ? "&manual=1" : ""}` : ""}`, { signal: AbortSignal.timeout(READ_MS) })).json()) as OverviewResponse;
        if (res.error) throw new Failure(res.error);
        setData(res);
        track("car_refresh", { trigger, result: "success" });
      } catch (e) {
        const timeout = (e as Error).name === "TimeoutError";
        track("car_refresh", { trigger, result: timeout ? "timeout" : "error" });
        setError(timeout ? pair("The car didn't answer in time.", "O carro não respondeu a tempo.") : problem(e));
      } finally {
        setLoading(false);
        reading.current = false;
        setReportKey((k) => k + 1);
        // Late pushes from the same reading still arrive for a moment.
        setTimeout(() => (ownRead.current = false), 5_000);
        announceRead();
      }
    },
    [vin],
  );

  useEffect(() => {
    // Like the official app: opening the page asks the car for fresh data once.
    // After that, only the Refresh button asks again.
    // A reload, a remount or BYD logins being paused never ask the car again:
    // they only read the server's copy.
    if (!vin || vehicles === null) return;
    // First what the server already has (memory or the last saved reading),
    // so the page is never empty, whatever its age; the car itself is not contacted.
    const pausedNow = pausedUntil !== null && pausedUntil > Date.now();
    // Set by the login page: right after a login the car is always read.
    let afterLogin = false;
    try {
      afterLogin = sessionStorage.getItem("byd-read-on-open") === "1";
      sessionStorage.removeItem("byd-read-on-open");
    } catch {}
    let live = true;
    fetch(`/api/vehicles/${encodeURIComponent(vin)}?peek=1`)
      .then((r) => (r.status === 200 ? (r.json() as Promise<OverviewResponse>) : null))
      .catch(() => null)
      .then((fresh) => {
        if (!live) return;
        const have = fresh && !fresh.error ? fresh : null;
        if (have) setData(have);
        const age = have ? Date.now() - Math.max(have.readAt ?? have.fetchedAt, have.liveAt ?? 0) : Infinity;
        const first = !openDecided;
        openDecided = true;
        if (pausedNow) {
          if (!have)
            setError(
              pair(
                `BYD refused the last login. The dashboard doesn't contact BYD until ${i18n("en").time(pausedUntil ?? 0)}; after that, press Refresh.`,
                `A BYD recusou o último login. O painel não contacta a BYD até às ${i18n("pt").time(pausedUntil ?? 0)}; depois carrega em Atualizar.`,
              ),
            );
          return;
        }
        if (travelling) {
          if (!have) setError(TRAVEL_NOTE);
          return;
        }
        // The rules: read after a login, on a fresh app open on Home, on a reload of Home when the
        // reading is 10+ min old, or with Refresh. Moving between pages never reads the car.
        const open = appOpenInfo();
        const onHomeLoad = first && open?.entry === "live";
        if (afterLogin || !have || (onHomeLoad && (open.fresh || age >= RELOAD_READ_MS))) void load(true);
      });
    return () => {
      live = false;
    };
    // Only when the car or the page changes, never on a pause ending.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vin, vehicles === null]);

  // Live updates: merge BYD pushes as they arrive; re-read the server's copy after other events.
  const [toast, setToast] = useState<LiveEvent | null>(null);
  const clearToast = useCallback(() => setToast(null), []);
  const peeking = useRef(false);
  const peek = useCallback(async () => {
    if (!vin || peeking.current) return;
    peeking.current = true;
    try {
      const r = await fetch(`/api/vehicles/${encodeURIComponent(vin)}?peek=1`, { signal: AbortSignal.timeout(ANSWER_MS) });
      if (r.status !== 200) return;
      const fresh = (await r.json()) as OverviewResponse;
      if (fresh.error) return;
      setData((cur) => {
        if (!cur) return fresh;
        const stamp = (d: OverviewResponse) => Math.max(d.fetchedAt, d.liveAt ?? 0);
        return stamp(fresh) >= stamp(cur) ? fresh : cur;
      });
    } catch {
      // offline: the next tick tries again
    } finally {
      peeking.current = false;
    }
  }, [vin]);
  const live = useLive(vin, (ev) => {
    if (ev.patch) setData((cur) => (cur ? applyPatch(cur, ev) : cur));
    if (ownRead.current) {
      if (ev.changes.length) setToast(ev);
      return;
    }
    if (!ev.patch && (ev.source === "refresh" || ev.source === "mqtt" || ev.source === "poll")) void peek();
    // Every automatic check, even with nothing new to save, sets the time of the next one.
    if (ev.event === "history" || ev.source === "refresh" || ev.source === "poll") setReportKey((k) => k + 1);
    if (ev.changes.length) setToast(ev);
  });
  // No timer: readings made by the background collector or by another tab
  // arrive through the live connection above (history / refresh events).

  // Trips, charges and past readings for the hero; read from this server, never from the car.
  useEffect(() => {
    // While the page reads the car, wait: the history is read once the reading is saved.
    if (!vin || reading.current) return;
    let live = true;
    getJson<HistoryReport & { error?: Said }>(`/api/history/${encodeURIComponent(vin)}`)
      .then((res) => {
        if (live && !res.error) startTransition(() => setReport(res));
      })
      .catch(() => {}); // the hero shows its empty states
    return () => {
      live = false;
    };
  }, [vin, reportKey]);

  /**
   * In the cloud nothing tells an open page that an automatic reading ended. When its time passes with the page in
   * view, the page looks at the server's copy a few times and stops as soon as the next time is known, or for good
   * after the last look. Coming back to the page looks once. The car is never asked.
   */
  const nextAt = report ? report.collector.next.at : null;
  useEffect(() => {
    if (nextAt === null) return;
    let looked = false;
    const look = () => {
      if (document.visibilityState !== "visible" || Date.now() < nextAt) return;
      looked = true;
      setReportKey((k) => k + 1);
    };
    const timers = LOOK_AFTER_MS.map((ms) => nextAt + ms - Date.now())
      .filter((wait) => wait > 0 && wait < 2 ** 31)
      .map((wait) => setTimeout(look, wait));
    document.addEventListener("visibilitychange", look);
    return () => {
      timers.forEach(clearTimeout);
      document.removeEventListener("visibilitychange", look);
      // The time changed after a look: the reading ended, so bring what it saw.
      if (looked) {
        void peek();
        announceRead();
      }
    };
  }, [nextAt, peek]);

  /** Looks at the server's copy again. The car is not asked. */
  const check = () => {
    void peek();
    setReportKey((k) => k + 1);
  };

  return { vehicles, vin, setVin, data, report, loading, error, now, pausedUntil, paused, stale, travelling, live, toast, clearToast, load, loadVehicles, check };
}
