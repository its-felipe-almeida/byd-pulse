import assert from "node:assert/strict";
import { test } from "node:test";
import { clock, estimateCharge } from "../src/lib/charging/estimate.ts";
import { batteryPower, bydMinutesLeft, chargeLimit, chargeStatus } from "../src/lib/format.ts";

const MIN = 60_000;
const NOW = Date.parse("2026-12-23T13:41:00Z");
const base = { soc: 60, readAt: NOW, powerKw: 1.85, capacityKwh: 45.1, capacityKnown: true, bydMinutes: null, limitSoc: 100, series: [] };
const minutes = (e, soc) => (e.targets.find((t) => t.soc === soc).at - NOW) / MIN;
/** A level read every 5 min, truncated to whole numbers like BYD's, rising at `rate` %/h until NOW. */
const ramp = (from, rate, mins) => Array.from({ length: Math.floor(mins / 5) + 1 }, (_, i) => ({ t: NOW - mins * MIN + i * 5 * MIN, soc: Math.floor(from + (rate * i * 5) / 60) }));
const withRamp = (from, rate, mins, extra = {}) => { const series = ramp(from, rate, mins); return estimateCharge({ ...base, soc: series.at(-1).soc, series, ...extra }); };
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} ± ${tol}`);

test("home charge: matches power over capacity, and stays close to BYD's own time", () => {
  const e = estimateCharge(base);
  assert.equal(e.basis, "power");
  near(minutes(e, 80), 292.5, 2, "80 %");
  near(minutes(e, 100), 585, 12, "100 %");
});

test("a real 1,9 kW home charge agrees with BYD's remaining time", () => {
  const at = (s) => Date.parse(`2026-12-23T${s}:00Z`);
  const series = [["12:21", 56], ["12:26", 56], ["12:56", 57], ["13:01", 58], ["13:11", 58], ["13:16", 59], ["13:26", 59], ["13:31", 60], ["13:36", 60]].map(([t, soc]) => ({ t: at(t), soc }));
  const e = estimateCharge({ ...base, powerKw: 1.8526, bydMinutes: 583, series });
  assert.equal(e.basis, "both");
  assert.equal(e.rough, false);
  near(minutes(e, 100), 583, 15, "100 %");
});

test("the measured rise corrects a power that doesn't match", () => {
  // Says 7 kW (15,5 %/h) but rises 13 %/h: heating the cabin, for example.
  const e = withRamp(40, 13, 90, { powerKw: 7 });
  assert.equal(e.basis, "both");
  assert.ok(e.ratePerHour > 12.5 && e.ratePerHour < 14.5, String(e.ratePerHour));
});

test("when both disagree a lot, the slower one is used and said to be rough", () => {
  const e = withRamp(40, 14, 60, { powerKw: 2 });
  assert.equal(e.rough, true);
  near(e.ratePerHour, (2 / 45.1) * 100, 0.01, "rate");
});

test("without power, only the readings; with too few, BYD's time; with nothing, no time", () => {
  const m = withRamp(40, 15, 60, { powerKw: null });
  assert.equal(m.basis, "measured");
  near(m.ratePerHour, 15, 1.5, "rate");
  const b = estimateCharge({ ...base, powerKw: null, bydMinutes: 600 });
  assert.equal(b.basis, "byd");
  near(minutes(b, 80), 300, 2, "80 %");
  assert.deepEqual(estimateCharge({ ...base, powerKw: null }), { kind: "none", reason: "no-data" });
  assert.deepEqual(estimateCharge({ ...base, soc: null }), { kind: "none", reason: "no-data" });
});

test("a capacity that is only a guess is not trusted over other sources", () => {
  assert.equal(withRamp(40, 15, 60, { capacityKnown: false, capacityKwh: 60, powerKw: 7 }).basis, "measured");
  assert.equal(estimateCharge({ ...base, capacityKnown: false, bydMinutes: 600 }).basis, "byd");
  assert.equal(estimateCharge({ ...base, capacityKnown: false }).rough, true);
});

test("charging with no power gives no time", () => {
  assert.deepEqual(estimateCharge({ ...base, powerKw: 0, bydMinutes: 600 }), { kind: "none", reason: "no-power" });
});

test("fast charge: the last part is much slower than a straight line, 80 % is not", () => {
  const e = estimateCharge({ ...base, soc: 40, powerKw: 50 });
  assert.equal(e.fast, true);
  const line = (soc) => ((soc - 40) / 100) * (45.1 / 50) * 60;
  assert.ok(minutes(e, 80) < line(80) * 1.25);
  assert.ok(minutes(e, 100) > line(100) * 1.6, `${minutes(e, 100)} vs ${line(100)}`);
});

test("already above 80 %, and at 100 %", () => {
  const e = estimateCharge({ ...base, soc: 85 });
  assert.equal(e.targets[0].at, null);
  assert.ok(e.targets[1].at > NOW);
  assert.deepEqual(estimateCharge({ ...base, soc: 100 }).targets.map((t) => t.at), [null, null]);
});

test("a charge limit replaces the 100 %", () => {
  const e = estimateCharge({ ...base, limitSoc: 90 });
  assert.deepEqual(e.targets.map((t) => t.soc), [80, 90]);
  assert.equal(e.limited, true);
  assert.deepEqual(estimateCharge({ ...base, limitSoc: 70 }).targets.map((t) => t.soc), [70]);
  assert.deepEqual(estimateCharge({ ...base, limitSoc: 80 }).targets.map((t) => t.soc), [80]);
});

test("driving, parked hours and pauses before the charge don't count", () => {
  const before = [{ t: NOW - 600 * MIN, soc: 90 }, { t: NOW - 500 * MIN, soc: 40 }, { t: NOW - 460 * MIN, soc: 40 }, { t: NOW - 95 * MIN, soc: 40 }];
  const series = [...before, ...ramp(40, 15, 90)];
  near(estimateCharge({ ...base, powerKw: null, soc: series.at(-1).soc, series }).ratePerHour, 15, 1.5, "rate");
  // 40 min of charge, an hour paused, 60 min of charge.
  const first = ramp(30, 15, 40).map((p) => ({ ...p, t: p.t - 120 * MIN }));
  const pause = Array.from({ length: 11 }, (_, i) => ({ t: NOW - 115 * MIN + i * 5 * MIN, soc: 40 }));
  const paused = [...first, ...pause, ...ramp(40, 15.5, 60)];
  const e = estimateCharge({ ...base, powerKw: 7, soc: paused.at(-1).soc, series: paused });
  near(e.ratePerHour, 15.5, 1.5, "rate after a pause");
  assert.equal(e.rough, false);
});

// The real readings of 23 December 2026: a charge stopped at 13:46 at 61 %, another was seen at 16:10. The hours in
// between counted as a very slow charge, and Agora said 100 % at 23:10 of the next day; BYD said 9 h 14 min.
const day = (s) => Date.parse(`2026-12-23T${s}:00Z`);
const stopped = [["12:56", 57, true], ["13:01", 58, true], ["13:16", 59, true], ["13:31", 60, true], ["13:41", 60, true], ["13:46", 61, false], ["14:16", 61, null], ["14:46", 61, false], ["15:17", 61, false], ["15:20", 61, false], ["15:22", 61, false], ["16:10", 62, true]].map(([t, soc, charging]) => ({ t: day(t), soc, charging }));
const second = { ...base, soc: 62, readAt: day("16:16"), powerKw: 1.8644 };
const left = (e) => (e.targets.at(-1).at - second.readAt) / MIN;

test("a second charge after a stop does not count the hours stopped", () => {
  const blind = stopped.map((p) => ({ t: p.t, soc: p.soc })); // the same levels, without knowing it was stopped
  for (const [what, series, bydMinutes] of [["with BYD's time", stopped, 554], ["without it", stopped, null], ["state unknown", blind, null], ["state unknown, with BYD's time", blind, 554]])
    near(left(estimateCharge({ ...second, bydMinutes, series })), 554, 15, what);
  // Still at the level where the first charge stopped.
  near(left(estimateCharge({ ...second, soc: 61, readAt: day("16:05"), series: blind.filter((p) => p.t < day("16:00")) })), 554, 20, "before the first new level");
  // Two readings later nothing of the morning is in the measured speed either.
  const later = [...stopped, { t: day("16:20"), soc: 62, charging: true }, { t: day("16:25"), soc: 63, charging: true }];
  assert.equal(estimateCharge({ ...second, soc: 63, readAt: day("16:30"), series: later }).basis, "power");
});

test("far from BYD's own time, BYD's is used; close to it, ours", () => {
  const far = estimateCharge({ ...base, powerKw: 0.6, bydMinutes: 583 });
  assert.equal(far.basis, "byd");
  near(minutes(far, 100), 583, 10, "100 %");
  assert.equal(estimateCharge({ ...base, powerKw: 9, bydMinutes: 583 }).basis, "byd");
  assert.equal(estimateCharge({ ...base, bydMinutes: 583 }).basis, "power");
});

test("the estimate moves little from one reading to the next", () => {
  const all = ramp(40, 15.5, 240);
  let last = null;
  for (let i = 1; i < all.length; i++) {
    const { t, soc } = all[i];
    const e = estimateCharge({ ...base, powerKw: 7, readAt: t, soc, series: all.slice(0, i) });
    const at = e.targets.at(-1).at;
    if (at === null) break;
    if (last !== null) assert.ok(Math.abs(at - last) < 15 * MIN, `${i}: ${(at - last) / MIN} min`);
    last = at;
  }
});

test("times: Lisbon, rounded to 5 min, with the day after midnight", () => {
  const tz = "Europe/Lisbon";
  const t = (s) => Date.parse(s);
  assert.deepEqual(clock(t("2026-12-23T18:23:40Z"), NOW, tz), { time: "18:25", day: null });
  assert.deepEqual(clock(t("2026-12-23T23:59:00Z"), NOW, tz), { time: "00:00", day: "amanhã" });
  assert.deepEqual(clock(t("2026-12-24T02:10:00Z"), NOW, tz), { time: "02:10", day: "amanhã" });
  assert.match(clock(t("2026-12-25T02:10:00Z"), NOW, tz).day, /sex/);
  // Summer time: 23:30 UTC is already the next day in Lisbon.
  assert.deepEqual(clock(t("2026-07-10T23:30:00Z"), t("2026-07-10T20:00:00Z"), tz), { time: "00:30", day: "amanhã" });
});

test("BYD fields: -1 means nothing to report, gl is the battery power in W", () => {
  const rt = { chargingState: -1, chargeState: 1, gl: 1852.6, chargePower: 1.9, remainingHours: 9, remainingMinutes: 43, fullHour: -1, fullMinute: -1 };
  assert.equal(chargeStatus(rt, null), "charging");
  assert.equal(chargeStatus({ chargingState: -1, chargeState: 15, connectState: -1 }, null), "idle");
  assert.equal(chargeStatus({ chargingState: -1, chargeState: -1 }, null), "unknown");
  near(batteryPower(rt, null), 1.8526, 1e-6, "gl");
  assert.equal(batteryPower({ ...rt, gl: 0 }, { chargePower: 1.9 }), 1.9);
  assert.equal(batteryPower({ rate: -6.6 }, null), 6.6);
  assert.equal(batteryPower({ rate: -1 }, null), null);
  assert.equal(bydMinutesLeft(rt, { fullHour: 10, fullMinute: 4 }), 583, "the car's own countdown is the newest");
  assert.equal(bydMinutesLeft({ remainingHours: -1, remainingMinutes: -1 }, { fullHour: 1, fullMinute: 35 }), 95);
  assert.equal(bydMinutesLeft({ remainingHours: -1 }, { fullHour: -1, fullMinute: -1 }), null);
  assert.equal(chargeLimit({}, { evSocLimit: "90" }), 90);
  assert.equal(chargeLimit({}, {}), null);
});
