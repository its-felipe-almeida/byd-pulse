import type { Snapshot } from "./types";

/** 30 days of simulated readings (commutes, a weekend trip, home and fast charges). */
export function demoSnapshots(capacityKwh: number, now = Date.now()): Snapshot[] {
  let seed = 42;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const out: Snapshot[] = [];
  const home = { lat: 38.7369, lon: -9.1427 };
  const work = { lat: 38.7223, lon: -9.1393 };
  const beach = { lat: 38.6979, lon: -9.4215 };
  let soc = 80;
  let odo = 18000;
  const startDay = new Date(now);
  startDay.setHours(0, 0, 0, 0);
  startDay.setDate(startDay.getDate() - 30);

  const push = (t: number, s: Partial<Snapshot>, at: { lat: number; lon: number } | null = home) =>
    out.push({ t, src: "demo", soc: Math.round(soc), rangeKm: Math.round(soc * 4.1), odoKm: Math.round(odo * 10) / 10, speed: 0, charging: false, chargePowerKw: null, lat: at?.lat ?? null, lon: at?.lon ?? null, ...s });

  const drive = (t: number, km: number, kwhPer100: number, to: { lat: number; lon: number }) => {
    const minutes = Math.max(10, Math.round(km / 0.7));
    const steps = Math.max(2, Math.round(minutes / 5));
    const last = out[out.length - 1];
    const from = last?.lat != null && last?.lon != null ? { lat: last.lat, lon: last.lon } : home;
    // A gently curving route with a little noise, like 5-minute GPS readings.
    const bend = (rand() - 0.5) * 0.4;
    for (let i = 1; i <= steps; i++) {
      odo += km / steps;
      soc -= ((km / steps) * kwhPer100) / 100 / capacityKwh * 100;
      const f = i / steps;
      const arc = Math.sin(Math.PI * f) * bend;
      const at =
        i === steps
          ? to
          : {
              lat: from.lat + (to.lat - from.lat) * f + (to.lon - from.lon) * arc + (rand() - 0.5) * 0.002,
              lon: from.lon + (to.lon - from.lon) * f - (to.lat - from.lat) * arc + (rand() - 0.5) * 0.002,
            };
      push(t + i * 5 * 60_000, { speed: i === steps ? 0 : 40 + Math.round(rand() * 50) }, at);
    }
    return t + steps * 5 * 60_000;
  };

  const charge = (t: number, target: number, kw: number, at: { lat: number; lon: number }) => {
    let time = t;
    const stepH = kw > 22 ? 5 / 60 : 0.25;
    push(time, { charging: true, chargePowerKw: kw }, at);
    while (soc < target) {
      time += stepH * 3600_000;
      soc = Math.min(target, soc + ((kw * stepH) / capacityKwh) * 100);
      push(time, { charging: soc < target, chargePowerKw: soc < target ? kw : null }, at);
    }
    return time;
  };

  for (let d = 0; d < 30; d++) {
    const day = new Date(startDay);
    day.setDate(day.getDate() + d);
    const base = day.getTime();
    if (base > now) break;
    const weekend = day.getDay() === 0 || day.getDay() === 6;
    push(base + 7 * 3600_000, {});
    if (!weekend) {
      let t = drive(base + 8 * 3600_000, 14 + rand() * 4, 13 + rand() * 3, work);
      push(t + 3 * 3600_000, {}, work);
      t = drive(base + 18 * 3600_000, 15 + rand() * 6, 14 + rand() * 4, home);
      if (soc < 45) charge(t + 30 * 60_000, 80, 7.2, home);
    } else if (day.getDay() === 6) {
      let t = drive(base + 10 * 3600_000, 32, 16.5, beach);
      t = charge(t + 20 * 60_000, Math.min(95, soc + 35), 85, beach);
      drive(base + 17 * 3600_000, 33, 15.2, home);
    }
    push(base + 23 * 3600_000, {});
  }
  return out.filter((s) => s.t <= now);
}
