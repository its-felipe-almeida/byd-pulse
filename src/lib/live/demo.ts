import "server-only";
import { isDemoMode } from "@/lib/byd/config";
import { CLOUD } from "@/lib/cloud/queue";
import { getUser, userState, type UserId } from "@/lib/users/registry";
import { record } from "./bus";

/** Demo mode only: a fake BYD push every 25 s, so the live updates and the event log can be seen without a car. */
export function startDemoEvents(uid: UserId, vin: string): void {
  if (CLOUD) return; // no process stays running to simulate them
  const started = userState(uid, "demo", () => new Set<string>());
  if (started.has(vin)) return;
  started.add(vin);
  let n = 0;
  let locked = true;
  let soc = 72;
  record(uid, { vin, source: "demo", event: "demo", summary: "Modo demonstração: eventos simulados a cada 25 segundos", patch: { realtime: { leftFrontDoorLock: 2, rightFrontDoorLock: 2, leftRearDoorLock: 2, rightRearDoorLock: 2, elecPercent: soc, tempInCar: 27 } } });
  const timer = setInterval(() => {
    if (!getUser(uid) || !isDemoMode(uid)) {
      clearInterval(timer);
      started.delete(vin);
      return;
    }
    n++;
    if (n % 3 === 0) {
      soc = Math.min(100, soc + 1);
      const realtime = { elecPercent: soc, enduranceMileage: Math.round(soc * 4.1) };
      record(uid, { vin, source: "demo", event: "vehicleInfo", patch: { realtime }, raw: { event: "vehicleInfo", vin, data: { respondData: realtime } } });
    } else {
      locked = !locked;
      const l = locked ? 2 : 1;
      const realtime = { leftFrontDoorLock: l, rightFrontDoorLock: l, leftRearDoorLock: l, rightRearDoorLock: l, tempInCar: 26 + (n % 3) };
      record(uid, {
        vin,
        source: "demo",
        event: "vehicleStatusPush",
        patch: { realtime },
        raw: { event: "vehicleStatusPush", vin, data: { respondData: { doorLockDto: realtime } } },
      });
    }
  }, 25_000);
  timer.unref?.();
}
