# BYD's cloud

BYD doesn't publish this API. This page describes what the dashboard uses, based on [BYD-re](https://github.com/pneuma6/BYD-re), [pyBYD](https://github.com/jkaberg/pyBYD) and the code in [`src/lib/byd`](../src/lib/byd). It can change at any time.

## Protocol

Every request is a `POST` with three layers:

1. **Inner JSON**, with the request's data, encrypted with AES-128-CBC. This becomes the `encryData` field.
2. **Outer JSON**, with the device's details, a SHA-1 signature (`sign`) and an MD5 `checkcode`.
3. **Bangcle envelope**: the outer JSON is encrypted with a white-box variant of AES and sent as `{"request": "F…"}`.

Replies go the other way. A `code` of `0` means success, and the data comes encrypted in `respondData`.

The key of the inner JSON depends on the stage: at login it is derived from the password, afterwards from the `encryToken` received. The Bangcle cipher uses the tables in `data/bangcle_tables.bin`.

BYD's server rejects clocks that are wrong. If the difference is more than 30 seconds, the client corrects the time in the requests that follow.

## Endpoints

| Endpoint | Used for | Wakes the car |
|---|---|---|
| `/app/account/login` | Login | No |
| `/app/account/getAllListByUserId` | List of cars | No |
| `/vehicleInfo/vehicle/vehicleRealTimeRequest` and `…Result` | Telemetry | Yes |
| `/control/getGpsInfo` and `getGpsInfoResult` | Position | Yes |
| `/vehicleInfo/vehicle/getEnergyConsumption` | Consumption | No |
| `/control/smartCharge/homePage` | Charging | No |
| `/maintenance?s=App.AppMaintenance.getInfoFromOthers` | Services, at most every 6 hours | No |
| `/app/messageCenter/getUnReadMessageList` | Unread messages, at most every 6 hours | No |
| `/app/emqAuth/getEmqBrokerIp` | Address of the MQTT server | No |

The "Wakes the car" column is what the code assumes, not something BYD documents.

Telemetry and GPS are asynchronous: the first request wakes the car and returns a serial number, and the second is repeated up to ten times, over about 26 seconds, until there is an answer.

In services, the owner's e-mail and the garage's contacts and location are removed before they leave the server.

If another account shared the car with you, requests have to say so. The client works this out from the list of cars, and switches once if BYD says it is wrong.

## Session

On Vercel, the `data/…` files mentioned here are in [Supabase](supabase.md#pulse_docs), under the same names.

A login returns a session, which the dashboard uses for 12 hours at most. It is stored, encrypted, in `data/users/<id>/byd-session`, tied to the account and password (a wrong password never reuses the stored session), and reused when the server restarts.

If BYD says the session has expired (codes 1002, 1011, 1030, 3001 or 3003), the client deletes it, logs in and repeats the request once.

Signing in to the dashboard may end the session of the app on the phone, as happens with other unofficial integrations.

## Login limits and error 1033

BYD answers with code 1033, "Network busy", when it refuses a **login**. Other requests aren't affected: anyone who already has a session keeps working.

There are two known possible causes:

- **Too many logins in a short time.** The dashboard avoids this by keeping its session and pausing.
- **The format of the request.** In December 2026 several users of unofficial clients [started getting 1033](https://github.com/jkaberg/hass-byd-vehicle/issues/269). Following a fix in pyBYD, the dashboard stopped sending the `appName` field at login on 22 December 2026 (see the note in `login()`, in [`client.ts`](../src/lib/byd/client.ts)). `BYD_SEND_APP_NAME=1` puts the field back.

After a failed login, the dashboard doesn't try again with the same credentials during a pause that grows with each failure in a row: 5, 15, 30 and, at most, 60 minutes.

- During the pause, requests fail at once with the original message and the time of the next attempt, without contacting BYD. On the Home page, the Refresh button is disabled.
- The pause is stored in `data/users/<id>/byd-login-block.json` and survives server restarts.
- It only applies to the same credentials and the same login format. If you correct the password, you can try again straight away. Anyone who changes the login request should increase `LOGIN_FORMAT`, in `client.ts`, so that old pauses no longer count.
- A successful login clears it.
- The login page also has a limit of its own: at most 5 passwords refused by BYD per hour for each e-mail, and 12 in total. New registrations are counted apart: 5 per address and 10 in total. A failed attempt doesn't change the account, the session or the pause already stored.

After the pause, who tries again depends on the error:

| Error | Recording and MQTT | Dashboard pages |
|---|---|---|
| 1033 | Don't try by themselves | Only when reading the car (opening Home or Refresh) |
| Others | Yes | Only when reading the car (opening Home or Refresh) |

While they wait, recording and MQTT only check the local state, with no requests to BYD. They start again by themselves as soon as there is a session.

Without a session, asking for the list of cars (opening any page) doesn't log in: it uses each person's stored copy (`vehicles.json`). Only reading the car logs in.

### With more than one person

On a computer, all requests come from the same address. On Vercel, the address can change. It isn't known whether BYD counts logins per account, per address, or both. So:

- logins go through a queue, one at a time and 5 seconds apart (on Vercel, one queue per server);
- when the server starts on a computer, each person's recording starts 20 seconds after the one before. On Vercel, the cron job handles one person at a time;
- a 1033 for anyone holds everyone's background logins until that pause ends. Someone who presses Refresh can still try;
- anyone who isn't the owner can't set the background check below 15 minutes;
- there can be at most 10 accounts.

In normal conditions each person adds about two logins a day (a session lasts 12 hours) and, with the car parked, a reading every 30 minutes.

## Charging cable

The `connectState` field of the charging endpoint doesn't tell you about the cable: it goes to 1 right after a request wakes the car, and back to 0 later, with or without a cable (seen on 21 and 22 December 2026). The dashboard only treats the cable as plugged in when the real-time reading says so (`connectState` 1) or when the car is charging. See `cablePlugged()` in [`format.ts`](../src/lib/format.ts).

## Charging fields

Seen in a real charge on 23 December 2026:

| Field | Meaning |
|---|---|
| `chargingState`, `chargeState` | 1 charging, 2 charge finished, 9 scheduled, 0 or 15 not charging. In telemetry, `chargingState` is -1 (no information) and the right value is in `chargeState`; see `chargeCode()` in [`format.ts`](../src/lib/format.ts) |
| `gl` | Power into the battery, in watts. `chargePower` is the same value, rounded, in kW |
| `remainingHours`, `remainingMinutes` | Time to 100%, in telemetry. The charging endpoint calls them `fullHour` and `fullMinute`. It is the energy still needed divided by the power, without the slowing down at the end |
| `evSocLimit` | Charge limit, in % |

## MQTT

With an active session, the dashboard asks for the address of the notification server and connects over TLS (port 8883, unless BYD gives another). The connection's user name and password are worked out from the session. It subscribes to one channel, `oversea/res/<account id>`, and messages come encrypted with the session's key.

| | On Vercel | On a computer |
|---|---|---|
| When it is connected | Opens before each reading and closes 3 seconds after | Always |
| If it fails | The reading goes on without MQTT, and the next one tries again | Tries later |

The dashboard only receives over MQTT. It never publishes messages.

| Event | Contents |
|---|---|
| `vehicleInfo` | Telemetry |
| `vehicleStatusPush` | State by sections, joined into one |
| `smartCharge` | Charging |
| `remoteControl` | Reply to a position request, with the coordinates |
| Others | Recorded without being interpreted |

In practice, these messages mostly arrive in reply to the dashboard's own requests. BYD doesn't say when someone opens a door or locks the car.

Messages that can't be decrypted belong to another session of the account or to an old key. They are recorded as "Encrypted message" and ignored.

On a computer, after three connection errors in a row, the client stops and tries later, waiting 5, 15, 30 and 60 minutes. The BYD session is kept.
