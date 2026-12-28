# How everything communicates

Who talks to whom in BYD Pulse, when, how, and how each side proves who it is. This describes the dashboard [published on Vercel](vercel.md), which is the one in use. The differences on a computer are [at the end](#on-a-computer).

## Diagram

```mermaid
flowchart LR
  cron["cron-job.org"]
  browser["Browser<br/>(computer or phone)"]
  vercel["BYD Pulse<br/>on Vercel"]
  supabase[("Supabase<br/>encrypted data")]
  byd["BYD's cloud"]
  car["Car"]

  cron -->|"every 5 minutes"| vercel
  browser -->|"open pages, Refresh"| vercel
  vercel <-->|"read and write"| supabase
  vercel -->|"HTTPS: requests"| byd
  byd -->|"MQTT: notices, only during a reading"| vercel
  byd <-->|"mobile network"| car
```

Everything about the car goes through Vercel. The browser never talks to Supabase or to BYD's API. cron-job.org only gives the signal: it never receives any data about the car.

## Summary

| From → to | When | How | Proof of identity |
|---|---|---|---|
| Browser → Vercel | When you open a page, change a setting or press **Refresh** | HTTPS | The `byd_session` cookie, created at login |
| cron-job.org → Vercel | Every 5 minutes, always | HTTPS, `GET /api/cron` | `Authorization: Bearer <CRON_SECRET>` header |
| Vercel → Supabase | On every request that needs data | HTTPS, Supabase's REST API | `apikey` header with the secret key |
| Vercel → BYD | Only to read the car or check an account | HTTPS, encrypted `POST` | A BYD session, obtained with each person's account |
| BYD → Vercel | Only during a reading of the car | MQTT over TLS, on a connection opened by Vercel | Credentials taken from the BYD session |
| Browser → OpenStreetMap and BYD | When showing a map or the photo of the car | HTTPS, images only | None |
| Browser → Google (Firebase Analytics) | Only if it is set up and the person has accepted: when they open a page or use a button | HTTPS, usage events with no car data | Public values of the Firebase web app |
| Vercel → Google (Firebase) | Only if Firebase is set up, when the administrator opens Administration | HTTPS, asks whether the configuration is accepted | Public key of the web app |
| Computer → Supabase | Only when you run `npm run nuvem` | HTTPS, Supabase's REST API | The same secret key |
| GitHub → Vercel | On every push to `main` | Vercel's integration | The GitHub account linked to Vercel |

## Browser and Vercel

The pages get their data from the dashboard's own [`/api` routes](api.md).

1. **Login.** The browser sends the BYD e-mail and password. If the password matches the stored one, it is accepted without contacting BYD. A new account or a different password is checked with BYD. The first sign-in creates the account, while there are [free places](usage.md#more-than-one-person).
2. **Cookie.** The dashboard returns a cookie that lasts 30 days. It holds a date, the person's code and a signature, never credentials. JavaScript on the page can't read it (`httpOnly`).
3. **Every request.** [`proxy.ts`](../src/proxy.ts) checks the address, the origin and the cookie before letting it through. Each route then checks the person again, and that the car is theirs.

| Page | What it asks for | Contacts the car |
|---|---|---|
| Home | List of cars, last stored reading, history and recent events | Only in the cases listed in [Using the dashboard](usage.md#home-home) |
| History | Report for the chosen period | No |
| Events | Stored events | No |
| Settings | The person's settings | No |
| Administration | People and the state of their recording | No. **Test my BYD login** talks to BYD but doesn't wake the car |

**Events on an open page.** `GET /api/live/[vin]` sends the recent events once and closes. The page asks for them again when you come back to the tab and after a reading. If an automatic reading is due while the page is visible, Home checks up to five times, over three minutes, whether it has finished. It only looks at the stored copy. There are no other periodic requests.

**Usage statistics.** If [Firebase Analytics](analytics.md) is set up, the browsers of people who accepted send events straight to Google, not through Vercel. Until a person accepts, their browser makes no request to Google. Administration checks the configuration from Vercel, without anyone's data.

## cron-job.org and Vercel

On Vercel no process is always running. cron-job.org is what wakes the dashboard.

1. Every 5 minutes it calls `GET /api/cron` with the secret. Without the right secret, the answer is `401`.
2. The dashboard answers `200` straight away and carries on working, because cron-job.org only waits 30 seconds.
3. It skips anyone with [Travel Mode](usage.md#travel-mode) on. For everyone else, it checks whether it is time to read their car, starting with the administrator and then whoever has waited longest. **If it isn't, it doesn't contact BYD.**
4. If it is, it reads the car, saves the result and schedules the next reading: in 30 minutes (the interval in Settings), or in 5 during a charge or trip.

So cron-job.org shows 288 calls a day but, with a parked car and the default interval, the car is read about 48 times.

**A `200` doesn't mean the car was read**, only that the dashboard got the call. The result is in Administration and on the Events page. If 16 minutes go by without a call, Administration says that the scheduler isn't calling.

Once a day, the same call deletes the oldest events and keeps each person's 20,000 most recent.

## Vercel and Supabase

Supabase (in Ireland) stores everything that has to survive between requests. The Vercel functions run in Dublin, to be close to it. The dashboard uses the REST API (`/rest/v1`), with no direct database connection and no Supabase library.

1. **Before handling a request**, the dashboard asks which files have changed and fetches only those. Readings and events are only fetched when the route needs them.
2. **Before answering**, it saves what changed.
3. If Supabase fails, the answer is `503`. The dashboard never says something was saved when it wasn't.

Data is **encrypted on Vercel before it leaves**, and is only opened on Vercel or on your computer. [Supabase: tables and data](supabase.md) lists what the tables hold, what is stored and what isn't.

## Vercel and BYD

Reading the car uses two channels:

| Channel | What it is for |
|---|---|
| **HTTPS** | The dashboard asks: telemetry, position, charging, consumption, services and messages |
| **MQTT** | BYD sends: notices in reply to those requests. The GPS position often arrives only this way |

It goes in this order:

1. Take the turn in Supabase, so two servers don't talk to BYD for the same person at once.
2. Reuse the stored BYD session. It only logs in if there is no session or it is more than 12 hours old.
3. Ask BYD for the address of the MQTT server, connect, and subscribe to the account's channel.
4. Ask for the data over HTTPS. The car can take up to 30 seconds to wake up and answer.
5. Wait 3 more seconds for late notices, then **close the MQTT connection**.
6. Save the reading and the events, and release the turn.

If MQTT fails, the reading carries on over HTTPS alone. Anything BYD sends between two readings is not received.

An automatic reading asks for less than **Refresh** does: telemetry and charging, plus the position only when the car has moved, when a charge has started or ended, or to record where it was parked. The protocol is described in [BYD's cloud](byd-cloud.md).

## Secrets and where they are

| Secret | What it is for | Where it is |
|---|---|---|
| `CRON_SECRET` | cron-job.org proving who it is | Vercel, cron-job.org and `.env.vercel` on the computer |
| `SUPABASE_SECRET_KEY` | Vercel getting into Supabase | Vercel and `.env.vercel` |
| `BYD_SECRET_KEY` | Encrypting the data and signing the cookies | Vercel, `.env.vercel` and `~/.byd-pulse/secret.key` |
| BYD password and session | Signing in to BYD | Supabase, encrypted |

None of them is in the code or on GitHub. Never write their values in these documents.

## If a connection fails

| What fails | What happens |
|---|---|
| cron-job.org | Automatic readings stop. The pages and **Refresh** still work |
| Supabase | The dashboard answers `503` and doesn't open, because it can't check who you are |
| BYD (HTTPS) | Pages open with the stored data. The failure shows in Events and in Administration |
| BYD (MQTT) | The reading carries on. The position may be missing |
| BYD refuses the login (1033) | Recording stops and doesn't keep trying. See [Login limits](byd-cloud.md#login-limits-and-error-1033) |
| Google (Analytics) | Nothing changes in the dashboard. Events from that time are lost |
| Vercel | Nothing works and there are no readings for that time. The data is still in Supabase |

## On a computer

With `npm run secure` or `npm run dev`, the dashboard doesn't use Vercel, Supabase or cron-job.org:

| | On Vercel | On a computer |
|---|---|---|
| What starts the readings | cron-job.org | A timer in the server itself |
| Where the data is | Supabase, all encrypted | The `data/` folder. Only the BYD password and session are encrypted |
| MQTT | Open only during each reading | Always open |
| An open page | Gets the events once | Gets each event as it happens (Server-Sent Events) |
| Cookie key | Derived from `BYD_SECRET_KEY` | `data/session.key` |

Don't use both at once with the same account. That is why the dashboard on the computer stops opening after you send the data with `npm run nuvem`.
