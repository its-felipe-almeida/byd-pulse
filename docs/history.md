# History: recording and calculations

BYD only reports the car's current state. The dashboard stores readings over time and works out charges and trips from them. Trips and charges aren't stored: the report is rebuilt from the readings on each request, so fixing a rule also fixes the past.

## Where the readings come from

| Source (`src`) | When |
|---|---|
| `poll` | Background check: every 30 minutes, or every 5 during a charge or trip. None while [Travel Mode](#travel-mode) is on |
| `mqtt` | A notification from BYD. On Vercel, only those that arrive during a reading |
| `manual` | A full reading asked for by the Home page (on opening, after login or with Refresh) |

## Format

One line of JSON per reading. On a computer it is in `data/users/<id>/history/<VIN>.jsonl`. On Vercel, each line is encrypted and stored in the [`pulse_lines`](supabase.md#pulse_lines) table. An example with made-up values:

```json
{"t":1767225600000,"src":"poll","soc":72,"rangeKm":298,"odoKm":18342,"speed":0,"charging":false,"chargePowerKw":null,"lat":null,"lon":null,"gpsT":null,"raw":{"realtime":{}},"insideTemp":21}
```

| Field | Meaning |
|---|---|
| `t` | Time of the reading according to the car, in milliseconds |
| `soc` | Battery, in % |
| `rangeKm`, `odoKm`, `speed` | Range, odometer and speed |
| `charging` | `true`, `false`, or `null` if unknown |
| `chargePowerKw` | Power, only while charging |
| `lat`, `lon`, `gpsT` | GPS position and time, when asked for |
| `insideTemp` | Cabin temperature |
| `raw` | BYD's original reply |

A reading isn't stored if it:

- has neither battery nor mileage;
- isn't newer than the last one;
- has the same battery, mileage, charging state and speed, no GPS, and the last one is less than an hour old.

## Preparation

Sometimes BYD answers with the battery, range and odometer all at 0. That reply isn't stored. Any that older versions stored stay in the file but aren't used in any calculation or chart. A battery that is really at 0% always comes with the odometer, so it is kept.

Before the calculations, readings less than 30 seconds apart are merged, and the odometer is never allowed to go backwards.

## Charges

A charge joins consecutive readings in which the car says it is charging, or in which the battery went up without the car moving. It has to gain at least 1%.

| Value | How it is worked out |
|---|---|
| Energy | % gained × battery capacity |
| Power | The highest seen. If there is none, the average: energy ÷ duration |
| Type | DC above 22 kW, AC up to that |
| Km added | The range the car showed at the end of the charge minus the range at the start. If one is missing, or the difference isn't positive, it is an estimate marked with ≈: % gained × the km per 1% that the car showed during that charge |
| Place | A position read during the charge. If there is none, the closest in time among the readings before and after it with the car parked and the same odometer, marked with ≈. If there is none of those either, no location |
| Cost | Energy × price of the charge: the one you gave it in History or, without one, the one in Settings. `0` is a price (free charging) |

The energy is what **went into the battery**. The meter at home or on the charging point shows more, because charging loses some.

A charge's price is stored under the time the charge started. It is kept if the start is worked out again or if two charges turn out to be one.

## Charging estimate

During a charge, the Home page shows the estimated time of 80% and 100%. The calculation is in [`estimate.ts`](../src/lib/charging/estimate.ts). It runs in the browser with readings it already has, and isn't stored.

1. **Speed from the power**: power going into the battery (`gl`, in watts, or `chargePower`) ÷ capacity. The charger's losses are already taken off.
2. **Measured speed**: how much the percentage rose in the last hour and a half of this charge. It counts once at least 2% has been gained over at least 10 minutes. It ignores anything before a trip, a pause, Travel Mode, or the last reading that saw the car not charging.
3. **Combining them**: the measured speed counts for more as the charge goes on, up to 80%. If the two disagree a lot, it uses the slower one and warns that the time may change. If there is only one, it uses that. If there is neither, it uses BYD's remaining time.
4. **Safety check**: if the result differs by more than 30% from the pace implied by BYD's remaining time, it uses BYD's.
5. **Slowing down at the end**: starting from the current speed, each stretch is limited to what the battery accepts at that level. The curve follows the shape of the [published estimate for the 45.1 kWh ATTO 2](https://evkx.net/models/byd/atto_2/atto_2_45.12_kwh/chargingcurve/). For home charging it hardly shows. In fast charging it makes the last 20% much slower.

Times are rounded to 5 minutes. The method was compared with one real charge (23 December 2026, 1.9 kW, from 57% to 61%): the estimate for 100% was 4 minutes away from BYD's. That charge was interrupted, so its final time was never confirmed, and fast charging has only been tested with simulated data.

### When the car isn't charging

When the car isn't charging, the Home page can show how long it would take to reach 80% and 100% if you plugged it in right then. It is only an estimate: it doesn't start, schedule or store anything. It is worked out in the browser from the last percentage read, and changing the power makes no request to the server or the car.

- **Duration**: energy still needed ÷ power, with the same slowing down at the end (point 5). Here the curve is never exceeded: entering more power than the battery accepts doesn't shorten the time. The duration is rounded to 5 minutes, and the time shown is now plus that duration.
- **Charge limit**: if the car has a limit below 100%, it shows that limit instead of 100%.
- **Power of the last charge**: the average of the powers the car reported during the most recent charge in the whole history, whatever period is selected. It can be lower than the one in the charges table, which is the highest. If the car didn't report it, it is energy ÷ duration between the first and last readings while charging, with at least 5% gained. If that isn't possible either, for example for a charge that no reading saw, the page asks for a value instead of using an older charge.
- **What doesn't count as the last charge**: a rise of up to 2% that no reading saw charging, and anything [Travel Mode](#travel-mode) hid.
- **Accepted values**: from 0.5 to 200 kW. Outside that there is no result.

The power is what **reaches the battery**. The meter at home or the charging point shows a little more: a socket using 2.3 kW may give the battery about 1.9 kW.

## Trips

A trip starts when the mileage goes up. It ends at the last reading where it went up, once a reading shows the car stopped or more than 15 minutes pass without moving. Anything under 0.5 km is ignored.

| Value | How it is worked out |
|---|---|
| Distance | Difference in the odometer |
| Energy | Sum of the drops in battery × capacity. Regeneration that raises the % isn't subtracted |
| Consumption | Energy ÷ distance × 100 |
| Average speed | Distance ÷ duration, only with two or more readings while moving. Without them the real departure time isn't known, and the table says "no readings while moving" instead of making up a value |
| Departure | If the previous reading is old, it assumes 5 minutes before the first reading while moving (marked with ≈; hover over it to see between which times the car left). That window starts at the last check that saw the car parked, even if it wasn't stored because nothing had changed (it comes from the event log) |
| Start | Position of the first reading. If it has none, the position of an earlier reading with the same odometer, marked with ≈ |
| Destination | Position of the last reading with the car stopped. If it has none, the position of a later reading, still parked and with the same odometer, marked with ≈ |
| Cost | Energy × price of the trip: the one you gave it in History or, without one, the one in Settings. `0` is a price (free charging) |

A trip's price is stored under the odometer value where the trip ended, so it isn't lost when the trip's times are worked out again.

Positions that BYD sends over MQTT in reply to a GPS request (the `remoteControl` event) also count: when a reading has no position, it uses one from the event log less than 60 seconds away. No point is made up, and the stored readings aren't changed.

Consumption is marked with ≈ when the trip is under 10 km or used less than 3% of the battery. BYD gives the percentage in steps of 1%, and in a 60 kWh car each step is worth 0.6 kWh.

## Travel Mode

With [Travel Mode](usage.md#travel-mode) on, there are only readings when you press **Refresh**. Between two readings far apart there may have been several trips and charges, and treating them as one would give wrong times, consumption and power. So, when the mode covers more than 30 minutes between two readings:

- no trip or charge goes from one to the other. The one in progress ends at the last reading before, and a new one only counts from the first reading after;
- the kilometres and energy of that gap aren't in any total;
- the estimated time of 80% and 100% ignores what came before.

Up to 30 minutes, the usual interval for a parked car, the normal rules apply. So several readings in a row with **Refresh** still show a trip or a charge.

If the first reading after turning the mode off shows the same battery and mileage, the car did nothing in between and nothing is ignored. The times when the mode was on are kept in `travel.json`. The calculation is in [`gaps.ts`](../src/lib/history/gaps.ts).

## Battery capacity

In order: the value in Settings, the estimate from the model name and, finally, 60 kWh. If consumption always looks too high or too low, check this value first.

## Totals

- Days and months follow the `BYD_TIME_ZONE` time zone. A trip or charge counts on the day it started.
- Average consumption only appears from 5 km in the period.
- The daily, weekly, monthly and total cost is the sum of the cost of the **trips** (energy used × price of each trip), so that it matches the trips table. A charge's price only changes the cost of that charge: it isn't part of these totals and doesn't change the trips.
- "Cost per 100 km" is that cost divided by the kilometres of the trips that have a price.
