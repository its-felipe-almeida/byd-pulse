import assert from "node:assert/strict";
import { test } from "node:test";
import { changeRows, fillPairs, notePairs } from "../src/lib/live/pairs.ts";

const ch = (key, from, to, extra = {}) => ({ section: "charging", key, from, to, ...extra });
const text = (changes) => changeRows(changes).map((r) => (r.text ? `${r.text.label.pt}: ${r.text.from} → ${r.text.to}` : r.change.key));
const ev = (id, changes, raw) => ({ id, at: id, vin: "V", source: "poll", event: "poll", level: "info", changes, raw });

test("only the minutes changed: the hours are shown too (the event of 23 Dec, 16:40)", () => {
  const noted = notePairs([ch("fullMinute", 47, 51)], (section, key) => ({ "charging.fullHour": 8 })[`${section}.${key}`]);
  assert.deepEqual(text(noted), ["Tempo até carga completa: 8 h 47 min → 8 h 51 min"]);
});

test("only the hours changed, or both: one row, in the place of the first half", () => {
  assert.deepEqual(text([ch("fullHour", 10, 9, { other: 4 })]), ["Tempo até carga completa: 10 h 4 min → 9 h 4 min"]);
  assert.deepEqual(text([ch("fullHour", 10, 9), ch("soc", 60, 61), ch("fullMinute", 4, 39)]), ["Tempo até carga completa: 10 h 4 min → 9 h 39 min", "soc"]);
  assert.deepEqual(text([ch("fullMinute", 5, 0, { other: 0 })]), ["Tempo até carga completa: 5 min → 0 min"]);
});

test("the car's own countdown and the scheduled start are paired the same way", () => {
  const rt = (key, from, to, other) => ({ section: "realtime", key, from, to, other });
  assert.deepEqual(text([rt("remainingMinutes", 15, 14, 9)]), ["Tempo até carga completa: 9 h 15 min → 9 h 14 min"]);
  assert.deepEqual(text([rt("remainingMinutes", 47, 51, 8), ch("fullMinute", 47, 51, { other: 8 })]), ["Tempo até carga completa: 8 h 47 min → 8 h 51 min"], "the same time twice is one row");
  assert.deepEqual(text([rt("bookingChargingHour", 0, 23, 5)]), ["Início da carga agendada: 00:05 → 23:05"]);
});

test("-1 is never a time, and an unknown half is not hidden", () => {
  assert.deepEqual(notePairs([ch("fullMinute", 47, 51)], () => -1), [ch("fullMinute", 47, 51)]);
  assert.deepEqual(text([ch("fullMinute", 47, 51)]), ["Tempo até carga completa: ? h 47 min → ? h 51 min"]);
  assert.deepEqual(text([ch("fullHour", -1, 9), ch("fullMinute", -1, 4)]), ["Tempo até carga completa: — → 9 h 4 min"]);
});

test("events already stored: from their payload, or from the event before", () => {
  const push = { ...ev(1, [{ section: "realtime", key: "remainingMinutes", from: 34, to: 31 }]), raw: { data: { respondData: { remainingHours: 9, remainingMinutes: 31, fullHour: -1 } } } };
  const poll = ev(2, [ch("fullMinute", 34, 31)], { realtime: { fullHour: -1 }, charging: { fullHour: 9, fullMinute: 31 } });
  const refresh = ev(3, [ch("fullMinute", 31, 29)]);
  const otherCar = { ...ev(4, [ch("fullMinute", 31, 29)]), vin: "W" };
  const out = fillPairs([push, poll, refresh, otherCar]).map((e) => text(e.changes)[0].split(": ")[1]);
  assert.deepEqual(out, ["9 h 34 min → 9 h 31 min", "9 h 34 min → 9 h 31 min", "9 h 31 min → 9 h 29 min", "? h 31 min → ? h 29 min"]);
});
