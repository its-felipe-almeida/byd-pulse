# BYD Pulse

A web dashboard, in English and Portuguese, for keeping an eye on a BYD car. It reads the same cloud as the official BYD app and shows the battery, range, charging, location and state of the car. It also keeps a history of charges and trips, which BYD itself doesn't.

This is a personal, unofficial project with no connection to BYD. Several people can use it, each with their own BYD account and seeing only their own car.

It runs at <https://bydpulse.vercel.app> and needs no computer left on. The same code also runs [on a computer](#run-it-on-a-computer).

## How it works

```mermaid
flowchart LR
  cron["cron-job.org"]
  browser["Browser"]
  vercel["BYD Pulse<br/>on Vercel"]
  supabase[("Supabase")]
  byd["BYD's cloud"]
  car["Car"]

  cron -->|"every 5 minutes"| vercel
  browser -->|"pages, Refresh"| vercel
  vercel <-->|"encrypted data"| supabase
  vercel <-->|"HTTPS and MQTT"| byd
  byd <--> car
```

- **cron-job.org** calls the dashboard every 5 minutes. The dashboard only reads the car when it is time: every 30 minutes, or every 5 during a charge or trip.
- **Vercel** shows the pages and talks to BYD.
- **Supabase** stores the readings, events and settings, all encrypted.

[How everything communicates](docs/communication.md) covers each connection, and [Supabase: tables and data](docs/supabase.md) covers what is stored.

## What it does

| Page | Address | What it is for |
|---|---|---|
| **Public page** | `/`, `/pt` | What BYD Pulse is. It says it is free, that the code is open and what to know first |
| **Demonstration** | `/demo` | The dashboard with a made-up car, without signing in |
| **Home** | `/home` | The car right now: battery, range, location, doors, tyres, climate, alerts |
| **History** | `/history` | Charges, trips, consumption, costs and route maps |
| **Events** | `/events` | A log of everything the server received from the car and from BYD, with filters. Administrator only |
| **Settings** | `/settings` | Language, light or dark theme, account, Travel Mode, automatic readings, battery, costs and support |
| **Administration** | `/admin` | People with access, how the dashboard is running, integrations and space used in Supabase. Administrator only |
| **Sign in** | `/login` | Sign in with the BYD app account |

Pages open in your browser's language if it is Portuguese, and in English otherwise. You can change them to Portuguese in Settings or on the login page, and the browser remembers the choice. See [Language](docs/usage.md#language).

The dashboard only reads data. It doesn't lock the car, start the climate control or send it any other command.

## Run it on a computer

Do this to develop, or to use the dashboard without Vercel. If your data has already been sent to Supabase, the dashboard on the computer won't open: see [Go back to the Mac](docs/vercel.md#go-back-to-the-mac).

You need Node.js 24.12 or later (the 24 LTS version is fine), and a BYD app account with the car in it.

```bash
npm install
npm run dev
```

Open <http://localhost:3000> and sign in with your BYD app e-mail and password. **The first account to sign in becomes the owner of the dashboard**, so sign in before you open it to anyone else. You don't need a configuration file. To change the optional settings, copy [`.env.example`](.env.example) to `.env.local`.

After that, anyone whose BYD account has a car can register just by signing in, up to 10 accounts in all. See [More than one person](docs/usage.md#more-than-one-person).

For everyday use, and to open the dashboard on your phone over an encrypted connection:

```bash
npm run secure
```

The first time, you need to [set up the phone](docs/https.md#set-up-the-phone-once).

On a computer, history is only recorded while the server is running. See [Operations](docs/operations.md) to keep it on, or [Publish on Vercel](docs/vercel.md) so you don't need the computer.

On the login page, choose the region and country where your BYD account was created. Sign-in is by e-mail. See [Accounts from other countries](docs/configuration.md#accounts-from-other-countries).

## Contributing

Reports, ideas and code are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). For a security problem, see [SECURITY.md](SECURITY.md).

## Documentation

| Document | What is in it |
|---|---|
| [How everything communicates](docs/communication.md) | Who talks to whom, when, and how they prove who they are: browser, Vercel, cron-job.org, Supabase and BYD |
| [Supabase: tables and data](docs/supabase.md) | The tables, what is stored, what isn't, and for how long |
| [Using the dashboard](docs/usage.md) | What each page shows and what the values mean |
| [Configuration](docs/configuration.md) | Every setting and environment variable |
| [Usage statistics](docs/analytics.md) | Firebase Analytics: how to turn it on, consent, events, and what is never sent |
| [Operations](docs/operations.md) | Keeping the dashboard running, data files, backups, privacy and troubleshooting |
| [Publish on Vercel](docs/vercel.md) | Step by step, plus the free plans' limits, backups and going back to the Mac |
| [HTTPS and phone access](docs/https.md) | Encrypted connection on the local network and the phone's certificate |
| [Architecture](docs/architecture.md) | How the code is organised and how data moves through it |
| [History](docs/history.md) | How charges and trips are found, and how the numbers are worked out |
| [BYD's cloud](docs/byd-cloud.md) | Protocol, endpoints, session, login limits and MQTT |
| [Internal API](docs/api.md) | The dashboard's HTTP routes |

## Three things to know

- **Every full reading wakes the car.** It happens when you open the Home page (at most once every 10 minutes per tab), when you press Refresh, and during background recording. Reading too often uses battery. [Travel Mode](docs/usage.md#travel-mode) turns off everything except the button.
- **BYD can refuse logins** with error 1033, "Network busy". The dashboard keeps its session and pauses between attempts. See [Login limits](docs/byd-cloud.md#login-limits-and-error-1033).
- **The data is personal.** In Supabase everything is encrypted. On a computer, the `data/` folder holds everyone's accounts, sessions and car positions: passwords are encrypted, history isn't. Personal files and `.env.vercel` are kept out of git and should stay that way.

## Technology

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 and MQTT. The published version uses the free plans of Vercel, Supabase (PostgreSQL) and cron-job.org, and optionally Firebase Analytics. On a computer there is no database: everything is in files in the `data/` folder.

## Credits and licences

The code of BYD Pulse is under the [MIT licence](LICENSE): you can use it, change it and share it, as long as you keep the copyright notice. What comes from others keeps its own licence:

- The BYD protocol was documented by [pneuma6/BYD-re](https://github.com/pneuma6/BYD-re) and [jkaberg/pyBYD](https://github.com/jkaberg/pyBYD). The cipher tables and the ported logic come from pyBYD, under the MIT licence ([data/PYBYD_LICENSE](data/PYBYD_LICENSE)).
- Photos are from Unsplash. Authors are listed in [CREDITS.md](src/assets/backgrounds/CREDITS.md).
- Maps are from [OpenStreetMap](https://www.openstreetmap.org/copyright).
