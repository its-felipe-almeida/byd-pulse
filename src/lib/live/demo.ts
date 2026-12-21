import "server-only";
import { record } from "./bus";

/** Demo mode only: a fake BYD push every 25 s, so the live updates and the event log can be seen without a car. */
const g = globalThis as unknown as { bydDemoLive?: Set<string> };

export function startDemoEvents(vin: string): void {
  const started = (g.bydDemoLive ??= new Set());
  if (started.has(vin)) return;
  started.add(vin);
  let n = 0;
  let locked = true;
  let soc = 72;
  record({ vin, source: "demo", event: "demo", summary: "Modo demonstração: eventos simulados a cada 25 segundos", patch: { realtime: { leftFrontDoorLock: 2, rightFrontDoorLock: 2, leftRearDoorLock: 2, rightRearDoorLock: 2, elecPercent: soc, tempInCar: 27 } } });
  setInterval(() => {
    n++;
    if (n % 3 === 0) {
      soc = Math.min(100, soc + 1);
      const realtime = { elecPercent: soc, enduranceMileage: Math.round(soc * 4.1) };
      record({ vin, source: "demo", event: "vehicleInfo", patch: { realtime }, raw: { event: "vehicleInfo", vin, data: { respondData: realtime } } });
    } else {
      locked = !locked;
      const l = locked ? 2 : 1;
      const realtime = { leftFrontDoorLock: l, rightFrontDoorLock: l, leftRearDoorLock: l, rightRearDoorLock: l, tempInCar: 26 + (n % 3) };
      record({
        vin,
        source: "demo",
        event: "vehicleStatusPush",
        patch: { realtime },
        raw: { event: "vehicleStatusPush", vin, data: { respondData: { doorLockDto: realtime } } },
      });
    }
  }, 25_000).unref?.();
}
