/** The made-up car of the public page has to add up, because its numbers are shown side by side. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { DEMO } from "../src/lib/demo.ts";

test("the totals are the sum of the days shown", () => {
  for (const field of ["km", "kwhUsed", "kwhCharged", "trips", "charges", "cost"]) assert.ok(Math.abs(DEMO.days.reduce((n, d) => n + d[field], 0) - DEMO.totals[field]) < 0.05, field);
  assert.equal(DEMO.dayKeys.length, 30);
  assert.ok(DEMO.days.every((d) => DEMO.dayKeys.includes(d.key)));
});

test("the battery never runs out, and ends charging, with a time for 80% and 100%", () => {
  assert.ok(DEMO.report.socSeries.every((r, i, all) => r.soc > 15 && r.soc <= 100 && (!i || r.t >= all[i - 1].t)));
  const last = DEMO.report.socSeries.at(-1);
  assert.deepEqual([last.t, last.soc, last.charging], [DEMO.now, DEMO.soc, true]);
  assert.deepEqual(DEMO.targets.map((g) => g.soc), [80, 100]);
  assert.ok(DEMO.targets.every((g) => g.at > DEMO.now));
});
