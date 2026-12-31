# Architecture

## Overview

A single Next.js application does everything: it serves the pages, provides the internal API, talks to BYD's cloud and reads the car in the background. The same code runs in two ways:

| | On Vercel (in use) | On a computer |
|---|---|---|
| Data | Supabase | Files in `data/` |
| Automatic readings | cron-job.org calls `/api/cron` | A timer in the process |
| MQTT | Only during a reading | Always connected |
| Servers | Several at once | Just one |

Which one depends only on whether `SUPABASE_URL` is set (`CLOUD`, in [`queue.ts`](../src/lib/cloud/queue.ts)). The connections between services are in [How everything communicates](communication.md). This document is about the inside of the code.

```mermaid
flowchart TD
  browser["Browser"]
  proxy["proxy.ts<br/>checks the session"]
  api["/api routes"]
  service["byd/service.ts<br/>cache and full reading"]
  collector["history/collector.ts<br/>background recording"]
  cron["cloud/car.ts<br/>called by cron, only on Vercel"]
  client["byd/client.ts<br/>session and protocol"]
  bus["live/bus.ts<br/>events"]
  files[("data/<br/>on Vercel, a copy of Supabase")]
  byd["BYD's cloud"]

  browser --> proxy --> api
  api --> service
  service --> client
  api -->|/api/cron| cron --> collector
  collector --> client
  client -->|encrypted HTTPS| byd
  byd -->|MQTT| collector
  service --> bus
  collector --> bus
  service --> files
  collector --> files
  bus --> files
  bus -->|SSE| browser
```

On Vercel, the reading route (**Refresh**) also goes through `cloud/car.ts`, which takes the turn and opens MQTT before calling `service.ts`.

## More than one person

`data/users.json` says who uses the dashboard. Its `allowed` list is no longer used, and is only there because older versions need it. Everything else about each person is in `data/users/<id>/` and, in memory, in `userState(id, …)`.

- **The person always comes from the cookie.** `currentUser()` or `vehicleParam()` returns them, and every server function receives that `UserId` explicitly. There is no global "current" account that some part could use by mistake. `UserId` is its own type: passing a VIN in its place doesn't compile.
- **`isAdmin()` decides who the administrator is**, in `registry.ts`: the `BYD_OWNER_EMAIL` account or, without that variable, the owner. It is checked in `proxy.ts`, in [`src/app/admin/page.tsx`](../src/app/admin/page.tsx), in [`src/app/events/page.tsx`](../src/app/events/page.tsx), in `/api/people`, in `/api/integrations` and in `/api/events`. The `byd_admin` cookie gives access to nothing. With the `byd_view` cookie (**See without administrator access**), `asSeen()`, in `session.ts`, makes the administrator an ordinary person for that request, so `isAdmin()` says no. It can only take access away.
- **The car must belong to the caller's account.** Two people who share the same car in BYD have separate readings, history and events.
- **Each person has their own BYD client, recording and MQTT connection.** Logins go through a shared queue, because BYD sees them all coming from the same address.
- **Someone who has been removed doesn't get a folder again.** `prepareUserDir` refuses to write for anyone no longer on the list.

## On Vercel

With `SUPABASE_URL` set, the same code runs without a disk or a permanent process. `data/` becomes a temporary copy of what is in Supabase:

- **Before each request**, `pullDocs()` fetches what changed. Readings and events are only fetched when the route needs them (`pullLines()`).
- **Before answering**, `flush()` saves what was written. If Supabase fails, the answer is `503`, never a false success.
- **Recording** is a call to `/api/cron` every 5 minutes. It answers at once and then reads the cars, only the ones that are due.
- **One server at a time talks to BYD** for each person (`alone()`), and MQTT is only connected during the reading.
- **One server at a time changes the list of people** (`changingPeople()`). It is a single file, so two changes at once could lose a person or go over the limit.
- **Every line and file is encrypted** before it leaves (`format.mjs`), with unreadable names.
- **Nothing waits in memory.** The last reading, the last known values and the time of the next reading are saved, because the next request may go to another server.

The tables, columns and functions are explained in [Supabase: tables and data](supabase.md) and created by [`supabase/esquema.sql`](../supabase/esquema.sql). If you change the format, keep `scripts/nuvem.mjs` in step, because it uses the same file.

## How the code is organised

### Server

| File | What it does |
|---|---|
| [`src/proxy.ts`](../src/proxy.ts) | Requires a session on every page and route. It is what Next.js used to call middleware |
| [`src/instrumentation.ts`](../src/instrumentation.ts) | Prepares the data and starts recording when the server starts. Does nothing on Vercel |
| [`src/lib/users/registry.ts`](../src/lib/users/registry.ts) | People, and each person's folder and memory |
| [`src/lib/users/limits.ts`](../src/lib/users/limits.ts) | How many accounts there can be, and the shortest interval between background checks for anyone who isn't the owner |
| [`src/lib/users/upgrade.ts`](../src/lib/users/upgrade.ts) | Moves the data of the single-user version to the owner |
| [`src/lib/auth/session.ts`](../src/lib/auth/session.ts) | Creates, checks and ends sessions |
| [`src/lib/auth/admin-hint.ts`](../src/lib/auth/admin-hint.ts) | Names of two cookies: `byd_admin`, which only tells the menu what to show, and `byd_view`, for seeing the dashboard without administrator access |
| [`src/lib/auth/limiter.ts`](../src/lib/auth/limiter.ts) | Limits login attempts |
| [`src/lib/demo-mode.ts`](../src/lib/demo-mode.ts), [`demo-api.ts`](../src/lib/demo-api.ts), [`demo-car.ts`](../src/lib/demo-car.ts) | The demonstration: its cookie, the answers `proxy.ts` gives to its API requests, and the made-up car behind them |
| [`src/lib/i18n/message.ts`](../src/lib/i18n/message.ts), [`old-text.ts`](../src/lib/i18n/old-text.ts) | The text of errors and events, in both languages, and the translation of what was stored before. See [Languages](#languages) |
| [`src/lib/security/`](../src/lib/security) | `request.ts` checks where requests come from and how big they are, `files.ts` handles file permissions, `secret.ts` encrypts BYD passwords and sessions |
| [`scripts/secure.mjs`](../scripts/secure.mjs) | HTTPS server in front of Next.js. See [HTTPS](https.md) |
| [`src/lib/settings/`](../src/lib/settings) | `schema.ts` describes the settings, `store.ts` reads and saves them, `apply.ts` applies them and undoes them if BYD refuses |
| [`src/lib/byd/client.ts`](../src/lib/byd/client.ts) | Login, session, pauses after failures, and BYD's endpoints |
| [`src/lib/byd/crypto.ts`](../src/lib/byd/crypto.ts), [`bangcle.ts`](../src/lib/byd/bangcle.ts) | The protocol's encryption and signatures |
| [`src/lib/byd/config.ts`](../src/lib/byd/config.ts) | Regions, and the device the dashboard says it is |
| [`src/lib/byd/service.ts`](../src/lib/byd/service.ts) | Each person's client, cache, full reading and list of cars |
| [`src/lib/byd/visible.ts`](../src/lib/byd/visible.ts) | What people other than the administrator receive: which BYD fields, and events, errors and recording state without the diagnostics |
| [`src/lib/byd/plain-error.ts`](../src/lib/byd/plain-error.ts) | Errors in plain words, without codes, for people other than the administrator |
| [`src/lib/history/collector.ts`](../src/lib/history/collector.ts) | Periodic checks and MQTT |
| [`src/lib/cloud/`](../src/lib/cloud) | Vercel mode: `format.mjs` encrypts, `queue.ts` notes what is written, `mirror.ts` syncs with Supabase, `car.ts` reads the car for cron and on request, `status.ts` stores the state of the recording, `pace.ts` decides which cron call reads the car and gives the time of the next reading |
| [`scripts/nuvem.mjs`](../scripts/nuvem.mjs) | Sends the data to Supabase, checks it and brings it back |
| [`src/lib/history/store.ts`](../src/lib/history/store.ts) | Saves and loads readings |
| [`src/lib/history/last-gps.ts`](../src/lib/history/last-gps.ts) | Last known position, when a reading has none |
| [`src/lib/history/analytics.ts`](../src/lib/history/analytics.ts) | Finds charges and trips, and adds them up by day and month |
| [`src/lib/history/travel.ts`](../src/lib/history/travel.ts), [`gaps.ts`](../src/lib/history/gaps.ts) | When Travel Mode was on, and what the history can conclude about that time |
| [`src/lib/history/period.ts`](../src/lib/history/period.ts) | History periods: all, month or week |
| [`src/lib/history/trip-prices.ts`](../src/lib/history/trip-prices.ts) | kWh price of each trip and each charge |
| [`src/lib/history/report.ts`](../src/lib/history/report.ts), [`make-report.ts`](../src/lib/history/make-report.ts) | The first brings what is stored about a car, the second works out the report the pages use. The demonstration uses the second too |
| [`src/lib/charging/estimate.ts`](../src/lib/charging/estimate.ts) | Estimates when a charge reaches 80% and 100%, and how long one would take |
| [`src/lib/integrations/firebase.ts`](../src/lib/integrations/firebase.ts) | Asks Google whether it accepts the Firebase configuration |
| [`src/lib/live/bus.ts`](../src/lib/live/bus.ts) | Records events, works out what changed and tells open pages |
| [`src/lib/live/pairs.ts`](../src/lib/live/pairs.ts) | Joins BYD's separate hour and minute fields into one value in events |
| [`src/lib/live/location.ts`](../src/lib/live/location.ts) | Tells a reply with the car's location from a command |

### Interface

Each `page.tsx` in `src/app` only shows a component from `src/components`.

| File | What it does |
|---|---|
| [`dashboard.tsx`](../src/components/dashboard.tsx) | Home page. Its parts are in [`home/`](../src/components/home): `use-car.ts` loads the data and decides when the car is read, and the other files are the cards |
| [`hero.tsx`](../src/components/hero.tsx) | First screen of the Home page |
| [`battery-curve.tsx`](../src/components/battery-curve.tsx) | Battery curve of the Home page, also on the public page |
| [`charge-eta.tsx`](../src/components/charge-eta.tsx) | Estimated times during a charge, on the first screen |
| [`charge-simulator.tsx`](../src/components/charge-simulator.tsx) | **Estimate charge**: how long a charge would take, when the car isn't charging |
| [`history.tsx`](../src/components/history.tsx) | History page. Its parts are in [`history/`](../src/components/history): charges, trips, period, prices and the readings of a trip |
| [`events-page.tsx`](../src/components/events-page.tsx) | Events page, administrator only |
| [`settings-page.tsx`](../src/components/settings-page.tsx) | Settings page, generated from `schema.ts` |
| [`admin-page.tsx`](../src/components/admin-page.tsx) | Administration page: summary, people, system and integrations |
| [`people-card.tsx`](../src/components/people-card.tsx) | People card, in Administration |
| [`landing.tsx`](../src/components/landing.tsx), [`public-page.tsx`](../src/components/public-page.tsx) | Public page at the site's address |
| [`landing-motion.ts`](../src/components/landing-motion.ts), [`landing.css`](../src/components/landing.css) | What moves on the public page as it scrolls: the glow, the texts that appear letter by letter, the button in the bar and the photo |
| [`phone-demo.tsx`](../src/components/phone-demo.tsx) | The phone on the public page. Its car and the history shown there are made up, in [`src/lib/demo.ts`](../src/lib/demo.ts) |
| [`login-form.tsx`](../src/components/login-form.tsx) | Login form |
| [`install.tsx`](../src/components/install.tsx), [`install-boot.ts`](../src/components/install-boot.ts) | Installing on a phone: the notice, the card in Settings and the `/install` page. Chrome's offer to install arrives before the page is ready, so it is kept from `<head>`. There is no service worker on purpose: browsers no longer need one to install, and nothing about the car stays stored on the phone |
| [`live.tsx`](../src/components/live.tsx) | Real-time connection, events panel and readable field names |
| [`nav.tsx`](../src/components/nav.tsx) | Sidebar, header, footer, and redirecting when the session ends |
| [`language.tsx`](../src/components/language.tsx) | Page language, language switches and tab title |
| [`message-page.tsx`](../src/components/message-page.tsx) | Page not found and unexpected error |
| [`analytics.tsx`](../src/components/analytics.tsx) | Consent question and page counting |
| [`maps-button.tsx`](../src/components/maps-button.tsx) | Button that opens Google Maps |
| [`trip-map.tsx`](../src/components/trip-map.tsx) | Map of a trip or of the place of a charge, with no outside library |
| [`charts.tsx`](../src/components/charts.tsx) | SVG charts |
| [`raw-data.tsx`](../src/components/raw-data.tsx) | Table with every field, administrator only |
| [`scene.tsx`](../src/components/scene.tsx), [`scene-photo.ts`](../src/components/scene-photo.ts) | The glow behind every page, and the photo of the range card. The server chooses the photo, so that Home can ask for it at the start of the page. The `byd_photo` cookie has the number of the next one |
| [`ui.tsx`](../src/components/ui.tsx), [`icons.tsx`](../src/components/icons.tsx) | Reusable pieces and icons |

[`src/lib/analytics/`](../src/lib/analytics) is for the browser: `events.ts` lists what may be sent to [Firebase Analytics](analytics.md), and `track.ts` sends it.

[`src/lib/format.ts`](../src/lib/format.ts) is used on both sides. It turns BYD's values into numbers and dates and interprets the charging state. Anything that depends on the language, such as written dates, prices and the name of each code (door open or locked), is in [`src/lib/i18n/index.ts`](../src/lib/i18n/index.ts).

### Languages

**Every text a person reads exists in English and Portuguese**, written side by side:

| Where | How |
|---|---|
| In a component | `const { t } = useI18n()`, then `t("Trips", "Viagens")` |
| In a constant outside a component | `pair("Trips", "Viagens")`, shown with `t(pair)` |
| On the server: errors and events | `new Failure(pair("…", "…"))`, or a `pair()` in the answer or event. The page shows it with `say(text)` |
| Dates, numbers and prices | `fmt`, `fmtDate`, `money`, `time`, `date` and `decimal`, from `useI18n()`. Never a fixed language |

The server always sends and stores both languages, so the page can show either, even long after. A message can also have a `plain` version, without codes, for people other than the administrator. Until December 2026 only the Portuguese was stored: `old-text.ts` translates those texts when they are shown. New texts don't go there.

The chosen language is in the `byd_lang` cookie. Without it, `pickLang()` uses the language the browser asks for (`Accept-Language`), and English if it asks for neither. The layout reads this before drawing the page, so it already arrives in the right language. The English is British (day before month, 24-hour clock). Logic never compares displayed text: it uses BYD's codes, not words like "Open".

`tests/i18n.test.mjs` fails if a text exists in only one language, if the two versions have different values, or if a server text has no translation.

These documents are in English only.

### Search engines

Only the public page can appear in search results. It has one address per language, `/` and `/pt`, because a search engine sends no cookie and would otherwise only ever see the English one. [`site.ts`](../src/lib/site.ts) has everything they read: title, description, the link between the two addresses, the card for shared links, and the same facts in schema.org form. If the site's address changes, change `SITE` there.

- `publicPage()`, in `proxy.ts`, sends each visitor to the address of their language. A choice saved in the browser wins over the address. It also tells the page whether the visitor is signed in, which decides where its buttons lead.
- Every other page says `noindex`: in the layout, and in a header set in `next.config.ts`. The login page is included on purpose, because it asks for a BYD password and people should arrive at it from the page that explains why. A new public page needs its own `robots` metadata and a place in [`sitemap.ts`](../src/app/sitemap.ts).
- [`robots.ts`](../src/app/robots.ts) only blocks `/api/`. Private pages aren't listed there, because a search engine that can't ask for a page never reads its `noindex`.
- The pictures for shared links are `public/share-en.jpg` and `share-pt.jpg`. Make them again if the look of the Home page changes much.

## How data moves

### Full reading

1. The Home page calls `GET /api/vehicles/[vin]?refresh=1`. It doesn't while login is paused.
2. `getOverview` joins simultaneous requests for the same car into one.
3. Up to six requests go out in parallel: telemetry, GPS, consumption, charging, maintenance and messages. The last two are only repeated after 6 hours.
4. Each can fail on its own. The error goes in the `errors` field and the rest is shown.
5. The reading is saved in the history, kept in the cache, and creates a `refresh` event.

### Background recording

On a computer, it starts 5 seconds after start-up. On Vercel, each cron call checks whether it is time. It repeats every `BYD_POLL_MINUTES`, or every 5 minutes during a charge or trip. It asks for telemetry and charging. It only asks for GPS at the first reading, when the car has moved, or when a charge has started or ended. If the HTTP reply has no position, it waits up to 10 seconds for the one BYD sends over MQTT. After a trip it makes sure to get one position with the car parked: if that fails, it tries up to 3 more times, 5 minutes apart (each attempt may wake the car).

Alongside, it keeps the MQTT connection that BYD's notifications arrive on. On Vercel, `withPushes()` opens it before the reading and closes it 3 seconds after.

### Real time

Everything that arrives goes through `record()` in `bus.ts`, which:

1. compares it with the last known state and keeps what changed;
2. keeps the last 500 events in memory and adds to `events.jsonl`;
3. sends the event to open pages by Server-Sent Events (only on a computer).

On Vercel, the page gets the recent events once and asks again when you come back to the tab or after a reading.

The page applies the fields it receives without reloading. It doesn't check the car periodically: the Home page shows the server's copy (`peek=1`) when it opens, and only reads the car in the cases listed in [Using the dashboard](usage.md#home-home).

## State in memory

Each person's BYD client, cache, recording and events, and the session key, are kept in `globalThis`. That way they survive code reloads during development and exist only once per process. This is why, on a computer, the dashboard can't run as several instances. On Vercel it can, because `mirror.ts` forgets what is in memory when another server changes the matching file, and the session key is derived from `BYD_SECRET_KEY`.

## Decisions to respect

Each of these was made for a specific reason. Try not to undo them by accident.

| Decision | Reason |
|---|---|
| `proxy.ts` answers the demonstration's API requests itself | They never reach a route that can read somebody's data. A rewrite to another route made Next call itself without end when opened at `127.0.0.1` |
| An open page doesn't check the car periodically | Each check wakes the car. It reads after login, when the app is opened on Home, when Home is reloaded with data 10 minutes old or more, and with the button |
| With Travel Mode on, it is the server that refuses readings | An old page or another tab can't get around it. Only the button's request, with `manual=1`, goes through |
| On Vercel, only whoever has the turn talks to BYD | BYD accepts one MQTT connection per account, and a new login may end the previous session |
| Cron answers before reading the car | cron-job.org only waits 30 seconds, and turns the job off after many failures |
| Anything not saved in Supabase is never reported as saved | The answer is `503` |
| An MQTT error doesn't delete the BYD session | Logging in again at each error caused several logins an hour |
| After a 1033, recording doesn't log in by itself | Trying again in the background may make the block last longer |
| The time of each reading is the car's | It may be received much later |
| Only readings that change something, or one per hour, go into the history | Keeps the file small |
| Raw replies stay on disk and out of memory | They make it possible to look into old trips without weighing on the server |
| The interface is in European Portuguese for browsers that prefer Portuguese, and in English for the rest. Addresses are in English | Old Portuguese addresses are redirected in `next.config.ts` |
| Anyone with a car in their BYD account can register, but only up to 10 accounts | Each person adds requests to BYD from the same servers, and uses part of the free plans |
| A damaged `users.json` closes the dashboard | Read as empty, it would make the next person to sign in the owner |
| Analytics only sends values from a fixed list, and only after consent | The dashboard has positions, number plates and e-mails, which can't go to Google |
| The app's symbol is original | BYD's logo can't be used |

## Look and feel

There are two themes. The light one has white cards and navy text over a still glow of sky blue, and the dark one has pale text on navy over a deep blue glow. A small script in the page's `<head>` ([`theme-boot.ts`](../src/components/theme-boot.ts)) puts the theme on `<html>` as `data-theme` before anything is painted. It comes from the choice saved in the browser or, without one, from the system. `.on-dark` gives a part of a page dark colours in both themes, as in the range card and the navy sections of the public page, and `.on-theme` gives it back the page's own. Colours and sizes are CSS variables at the start of [`globals.css`](../src/app/globals.css), also available as Tailwind classes such as `text-ink-2` or `bg-surface-1`. Use them instead of a fixed colour, so that new things work in both themes.

- `--u` is the scale unit. It fits the first screen, the navigation and the header to the size of the window.
- `desk:` is the 1100 px breakpoint. Above it there is a sidebar, below it a bottom bar.
- `.glass` is for cards over the glow. `.btn` is the main button of a page, with `<ButtonDot />` inside. `.pop` is opaque, for things that float above content.
- Animations respect `prefers-reduced-motion`.
- On a phone, Home keeps room from the start for the texts that come with the car's data, so that the cards below don't move. [`hero-boot.ts`](../src/components/hero-boot.ts) remembers, in the browser, the height they had last time.
- The long parts of Home and History are drawn in small steps (`useDeferredValue` and `startTransition`), so that a slow phone answers to touches meanwhile. Keep it so when changing where their data is stored.

To add a photo: darken it, save it as WebP 1200 pixels wide, put it in `src/assets/backgrounds`, add it to the list in `scene.tsx`, and credit the author in `CREDITS.md`.

## Development

```bash
npm run dev      # development server
npm run lint     # ESLint
npm run build    # builds and checks the types
npm test         # after the build: runs everything in tests/
```

The tests, in `tests/`, need Node.js 22.18 or later and `openssl`. `npm test` stops at once if there is no build. The tests use a fake BYD and temporary folders: they never contact BYD or touch `data/`. The ones for Vercel mode (`cloud.test.mjs`) are skipped unless you point them to a PostgreSQL with PostgREST: the variables are at the start of the file, and `scripts/test-database.sh` prepares the database. Run lint, build and tests before publishing.

GitHub runs all of them, with a database, on every pull request and every push to `main` ([`ci.yml`](../.github/workflows/ci.yml)). It doesn't hold back Vercel, which publishes `main` at the same time.

**Every push to `main` publishes the dashboard on Vercel.** If you change `supabase/esquema.sql`, run it in the SQL Editor before the push: Vercel doesn't touch the database.

The project uses Next.js 16, which differs from earlier versions. See `node_modules/next/dist/docs/`, as [AGENTS.md](../AGENTS.md) says.

### Common tasks

**New text:** write it in both languages, as described in [Languages](#languages).

**New option for the administrator only:** mark it with `AdminMark`, from `ui.tsx`, the only sign used for this, and refuse or leave out its data on the server too.

**New setting:** add it to `SETTINGS`, in `schema.ts`, and read it with `setting()`, `flag()` or `numSetting()`, which take the person. The field appears in Settings by itself. Mark it `restart` if recording has to restart, `relogin` if it changes the account, and `admin` if only the administrator should see and change it.

**New BYD field:** look for its name in **All data**, on the Home page, with the administrator's account. Show it in the right card in `components/home/`, add it to `SHOWN`, in `visible.ts`, so that everyone else gets it too, and give it a readable name in `FIELDS`, in `live.tsx`, in both languages. Add it to the tests' made-up car as well, in `tests/sample-car.mjs`.

**New data file:** save it with `writePrivate()` or `appendPrivate()`, so that it goes to Supabase too, and add it to `forget()`, in `mirror.ts`, if it stays in memory. Add it to the list in [Supabase](supabase.md#pulse_docs).

**New car model:** add its usable capacity to `CAPACITY_BY_MODEL`, in `analytics.ts`. The first expression that matches wins, so more specific names come first.

### Code not used at the moment

`POST /api/vehicles/[vin]/realtime`, with the `quickPoll` function, comes from the time when the page checked the car periodically. On Vercel it answers without doing anything.
