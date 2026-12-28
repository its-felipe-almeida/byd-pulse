# Internal API

The routes used by the dashboard's pages and by cron-job.org. This isn't a stable public API. For the overall picture, see [How everything communicates](communication.md).

## Common rules

- All routes need the `byd_session` cookie, except `GET` and `POST /api/auth/login`, `POST /api/language` and `GET /api/cron`. The person is always the one in the cookie: no parameter can point to someone else. Without a session they answer `401` with `{"error": "…", "login": true}`.
- In the [demonstration](usage.md#the-demonstration-demo), with the `byd_demo` cookie and no `byd_session`, `proxy.ts` answers these routes by itself with a made-up car: `GET` for the list of cars, reading, history, live events and settings, `403` for anything that would change something, and `404` for the rest. Signing in deletes the cookie.
- Errors look like `{"error": {"en": "…", "pt": "…"}}`, with the text in both [languages](architecture.md#languages). Failures when talking to BYD use `502`.
- Any request that isn't a `GET` needs an `Origin` header matching the dashboard's own address. Requests made by other sites, `GET` included, get `403`.
- Only the administrator gets BYD's error codes. Everyone else gets the same errors in plain words ([`plain-error.ts`](../src/lib/byd/plain-error.ts)).
- With the `byd_view=1` cookie, the administrator is answered like anyone else, on every route. The cookie can only take access away. Signing in or out deletes it.
- `[vin]` is the vehicle's number, as it comes from `/api/vehicles`. A car that isn't in the caller's account gets `404`.
- While the data isn't ready (after an update, or if `data/users.json` is damaged), everything answers `503` with the reason. On Vercel, the same happens when Supabase fails or variables are missing.
- An address that isn't the dashboard's gets `421`.
- Answers carry `Cache-Control: no-store`, and request bodies can be at most 16 KB.

| Route | What it does | Contacts BYD |
|---|---|---|
| `GET /api/auth/login` | Whether registration is open, and whether accounts from any country can sign in | No |
| `POST /api/auth/login` | Sign in or register | For a new account, or if the account's details changed |
| `POST /api/auth/logout` | Sign out | No |
| `POST /api/language` | Save this browser's language | No |
| `GET /api/vehicles` | List of cars | If the copy in memory is more than an hour old. On Vercel it uses the stored copy |
| `GET /api/vehicles/[vin]` | Full reading | Yes, unless cached |
| `POST /api/vehicles/[vin]/realtime` | Light reading, not used at the moment | Yes. On Vercel, no |
| `GET /api/live/[vin]` | Real-time events | No |
| `GET /api/events/[vin]` | Stored events, administrator only | No |
| `GET /api/history/[vin]` | History report | Only for the list of cars |
| `GET /api/history/[vin]/readings` | Readings in a time range, administrator only | No |
| `PUT /api/history/[vin]/trip-price` | kWh price of a trip | No |
| `PUT /api/history/[vin]/charge-price` | kWh price of a charge | No |
| `GET /api/integrations` | State of Firebase, administrator only. Asks Google | No |
| `GET`, `POST /api/people` | People with access and state of the dashboard, administrator only | No |
| `GET`, `PUT`, `POST /api/settings` | Settings and actions | Depends |
| `GET /api/cron` | Checks the cars, only on Vercel. Asks for `Authorization: Bearer <CRON_SECRET>` instead of a session | Only when it is time |

## Session

### `GET /api/auth/login`

Returns `{"open", "max", "anyCountry"}`: whether someone new can register now, how many accounts there can be, and whether the login page lets people choose the country of their account (not on Vercel). It is public, because the login page uses it, and doesn't say who has an account.

### `POST /api/auth/login`

```json
{
  "username": "name@example.com",
  "password": "…",
  "region": "eu",
  "country": "PT",
  "language": "pt",
  "timeZone": "Europe/Lisbon",
  "identifierType": "0"
}
```

Only `username` and `password` are required. The first account becomes the owner. After that, the first sign-in with a BYD account that has a car creates an account, up to 10 in all. When they are taken, new e-mails are refused without asking BYD. If any of the account's details change, they are checked with BYD before being saved. If the check fails, nothing changes.

It answers `{"ok": true}` and sets the cookie, `400` if refused (also when registration is closed or the BYD account has no car), or `429` after too many attempts or too many new registrations.

### `POST /api/auth/logout`

Ends the session on the server, not just in the browser. The body is optional: `{"everywhere": true}` ends all of that person's sessions. `{"forget": true}` does the same and deletes the stored credentials. The page only uses the first form, with no body.

### `POST /api/language`

`{"lang": "en"}` or `{"lang": "pt"}`. Sets the `byd_lang` cookie for 400 days and answers `{"ok": true}`. Any other language gets `400`. It doesn't need a session, because the login page has the choice too.

## Cars

### `GET /api/vehicles`

Returns `{"vehicles": […]}`. With `?refresh=1` it ignores the copy in memory.

`loginPausedUntil` says until when logins are paused, in milliseconds, or `null`. `travelMode` says whether Travel Mode is on.

Without a BYD session it doesn't log in: it uses the last stored list. If BYD doesn't answer, it uses the last known list and adds `"offline": true` and `"warning"` with the reason.

### `GET /api/vehicles/[vin]`

| Parameter | Effect |
|---|---|
| none | Uses the cache if it is less than `BYD_CACHE_SECONDS` old |
| `refresh=1` | Always asks for new data and wakes the car |
| `refresh=1&manual=1` | The same, asked for with the **Refresh** button. The only one that reads the car with Travel Mode on |
| `peek=1` | Returns only what the server already has. `204` if there is nothing |

With Travel Mode on, any request without `refresh=1&manual=1` returns what the server already has, without contacting the car, or `409` if there is nothing (`204` with `peek=1`).

The answer follows the `VehicleOverview` type, in [`types.ts`](../src/lib/byd/types.ts). The `realtime`, `gps`, `energy`, `charging`, `maintenance` and `notifications` sections carry BYD's original fields, or `null` if they fail. The reason for each failure is in `errors`.

When `gps` has no position, `lastGps` has the last one stored, from the readings or the event log: `{"lat", "lon", "t"}`, with `t` in milliseconds, or `null` if there was never one. Finding it doesn't contact the car.

Only the administrator gets every field, with `"allData": true`. Everyone else gets only the ones that the cards on Home show, chosen in [`visible.ts`](../src/lib/byd/visible.ts). The same goes for the list of cars and for the `patch` in live events. BYD's original payloads, in the `raw` field of events, also go only to the administrator.

On Vercel there is only one reading at a time per person. If another is in progress, it waits up to 45 seconds and, if that one brought new data, uses it. If its turn doesn't come, it answers `502` and asks to try again in a minute.

### `POST /api/vehicles/[vin]/realtime`

Telemetry and charging, without GPS, at most once every 25 seconds per car, and never with Travel Mode on. The result arrives through the real-time channel. On Vercel it answers `{"skipped": true}`.

## Real time and events

### `GET /api/live/[vin]`

Server-Sent Events. It sends a `hello` with up to 200 recent events, then a `live` for each new event. Only the administrator gets events with `raw`, events that are only for diagnosis, and changes in fields without a readable name. For everyone else, a reply that only brings the location has `location: true` instead. A comment goes out every 20 seconds to keep the connection open. On Vercel it sends only the `hello`, with `once: true`, and closes.

A proxy in front of the dashboard must not buffer this answer. The `X-Accel-Buffering: no` header already handles that in nginx.

### `GET /api/events/[vin]?since=<ms>`

Administrator only: everyone else gets `403`. Returns `{"total", "truncated", "events"}`, oldest to newest, 5000 at most, with BYD's payloads. On Vercel it may return fewer, so that the answer fits in the 4.5 MB limit. The format is `LiveEvent`, in [`live/types.ts`](../src/lib/live/types.ts).

## History

### `GET /api/history/[vin]`

Report for a period: totals, charges, trips, days, summary, battery series and state of the recording. `collector.next` holds the next automatic reading: `state` (`on`, `off`, `travel`, `paused` or `stopped`) and `at`, the time in milliseconds, only with `on`. The administrator's report also has `admin: true`, `collector.mqtt` and `collector.lastError`.

| Parameter | Effect |
|---|---|
| `period=all` (default) | The whole history; daily chart of the last 30 days and battery of the last 14 |
| `period=m:YYYY-MM` | One calendar month |
| `period=w:YYYY-MM-DD` | The week (Monday to Sunday) that contains that day |

Trips and charges are found across all stored readings and then filtered by the day they started, in the `BYD_TIME_ZONE` time zone. The answer includes `period`, `periods` (months and weeks with data, newest first), `chartDays` and `breakdown` (by month, week or day). The format is `HistoryReport`, in [`history/types.ts`](../src/lib/history/types.ts), and the calculations are in [History](history.md).

Each charge in the report has:

| Field | Contents |
|---|---|
| `priceKwh`, `ownPrice`, `cost` | The price used, whether it is this charge's own, and the cost |
| `kmAdded`, `kmEstimated` | Kilometres of range the charge added, or `null`, and whether that was estimated from the percentage |
| `lat`, `lon`, `placeApprox` | Where it took place, or `null`, and whether the position comes from a reading before or after the charge |

### `GET /api/history/[vin]/readings?from=<ms>&to=<ms>`

Administrator only: everyone else gets `403`. Readings in the range with BYD's original reply, plus the last one before departure. The range can't be longer than 7 days.

Old readings, stored without the reply, take it from the event log when there is one less than two minutes away. `fromLog` says how many.

### `PUT /api/history/[vin]/trip-price`

```json
{ "key": "odo:1014", "price": "0,15" }
```

Saves the price per kWh of a trip. `key` is the trip's `key` in the report: the odometer value where it ended, which doesn't change when the trip's times are worked out again. `price` takes a number, or text with a comma or a point, from 0 to 100. `0` is a price (free charging); `null` or `""` deletes it, and the trip goes back to the price in Settings. It is stored in `data/users/<id>/history/<VIN>.trip-prices.json`.

### `PUT /api/history/[vin]/charge-price`

```json
{ "key": "at:1766500000000", "price": "0,15" }
```

Saves the price per kWh of a charge, with the same rules for `price`. `key` is the charge's `key` in the report: its start time, in milliseconds. It is stored in `data/users/<id>/history/<VIN>.charge-prices.json` and doesn't change trips or totals.

## Cron

### `GET /api/cron`

Only on Vercel. cron-job.org calls it every 5 minutes with `Authorization: Bearer <CRON_SECRET>`.

| Answer | Meaning |
|---|---|
| `200` `{"ok": true}` | Call accepted. The car is read afterwards, if it is time |
| `401` | Wrong or missing secret |
| `404` | The dashboard isn't running in Vercel mode |
| `503` | Environment variables are missing |

The `200` doesn't say whether the car was read. The result is in Administration and in Events. What happens at each call is in [How everything communicates](communication.md#cron-joborg-and-vercel).

## People

Administrator only: the `BYD_OWNER_EMAIL` account or, on a computer without that variable, the owner. Everyone else gets `403`.

### `GET /api/people`

| Field | Contents |
|---|---|
| `people` | One entry per person, described below |
| `max` | Maximum number of people |
| `legacy` | Whether there are still files from the single-user version |
| `cloud` | Whether it runs on Vercel |
| `scheduler` | On Vercel, `calling` (whether the cron job called in the last 16 minutes) and `lastCall`. On a computer it is `null` |
| `supabaseBytes` | On Vercel, the size of the whole database in bytes, or `null` if it couldn't be measured. On a computer the field isn't there |
| `canTransfer` | Whether the dashboard can be handed to someone else. `false` when `BYD_OWNER_EMAIL` is set |

Each person has `id`, `email`, `role`, `me`, `createdAt`, `status` (`recording`, `travel`, `paused`, `stopped` or `forgotten`), `failing` (whether the last check failed), `lastPoll`, `pollMinutes`, `cars` (how many cars they have) and `bytes` (size of their history, or `null` if it couldn't be measured). The administrator's own entry also has `lastError`, the text of the last error. The answer doesn't include the cars' names, VINs, positions or readings, or the text of other people's errors.

### `POST /api/people`

| Body | Effect |
|---|---|
| `{"action": "remove", "id": "…"}` | Removes the person and **deletes their data** |
| `{"action": "transfer", "id": "…"}` | Hands the dashboard to someone else. Answers `400` when `BYD_OWNER_EMAIL` is set |
| `{"action": "remove-legacy"}` | Deletes the files of the previous version |

## Settings

### `GET /api/settings`

Returns `cloud`, `role`, `settings` and `collector`. The password is never returned, only `isSet`. `BYD_MQTT` and `BYD_CACHE_SECONDS`, `collector.mqtt` and `collector.lastError` are only there for the administrator.

### `PUT /api/settings`

```json
{ "changes": { "BYD_PRICE_KWH": "0.18", "BYD_BATTERY_KWH": null } }
```

Values are text, and `null` goes back to the default. Everything is checked before it is saved. The account can't be changed here, only at login. Changing `BYD_MQTT` or `BYD_CACHE_SECONDS` is for the administrator only: everyone else gets `403`.

### `POST /api/settings`

Administrator only, on their own account. Everyone else gets `403`.

| `action` | Effect |
|---|---|
| `clear-cache` | Forgets the readings and list of cars in memory. No button uses it at the moment |
| `test-login` | Asks BYD for the list of cars, to check access |
| `restart-collector` | Restarts recording and MQTT. On Vercel, it schedules the reading for the next cron call |
