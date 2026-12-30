# Configuration

You don't have to configure anything: just sign in at `/login`. This document explains what you can change.

## Where each value comes from

In order of priority:

1. What the person saved in the dashboard (login and Settings), in `users/<id>/settings.json`: in the computer's `data/` folder or in [Supabase](supabase.md).
2. Environment variables (on Vercel, in **Settings → Environment Variables**) or `.env.local`, shared by everyone. Two exceptions: the BYD account there is only for the person with that e-mail, and the battery and costs are only for the owner.
3. The built-in value.

All settings are described in one place, [`src/lib/settings/schema.ts`](../src/lib/settings/schema.ts), used by both the server and the page. Reading and saving is in [`store.ts`](../src/lib/settings/store.ts).

On Vercel, a changed variable only counts after you publish again (**Redeploy**).

On a computer, to use `.env.local`, copy [`.env.example`](../.env.example) to it (`cp .env.example .env.local`) and remove the `#` from the lines you want to change. Restart the server after changing it. For example:

```bash
BYD_POLL_MINUTES=60
BYD_PRICE_KWH=0.18
```

## BYD account

Set on the login page.

| Variable | Built-in | Description |
|---|---|---|
| `BYD_USERNAME` | empty | E-mail of the BYD account |
| `BYD_PASSWORD` | empty | Password. Never sent to the browser |
| `BYD_PASSWORD_BASE64` | empty | `.env.local` only. The password in base64. It wins over `BYD_PASSWORD` in the same file |
| `BYD_REGION` | `br` | BYD server. Login saves `eu` |
| `BYD_COUNTRY_CODE` | `BR` | Country, two letters. Login saves `PT` |
| `BYD_LANGUAGE` | `pt` | Language of the BYD account. The [language of the pages](usage.md#language) is a separate choice, made in each browser |
| `BYD_TIME_ZONE` | see below | Time zone. Login saves `Europe/Lisbon` |
| `BYD_IDENTIFIER_TYPE` | `0` | `0` for e-mail, `1` for mobile phone |

The built-in values are still the Brazilian ones. If you only fill in the account in `.env.local`, set the region, country and time zone too. With no time zone set, requests to BYD use `America/Sao_Paulo` and the History calculations use `Europe/Lisbon`.

**A password with `$` or `#` in `.env.local`:** Next.js changes these characters when it reads the file. Use `BYD_PASSWORD_BASE64` with the result of `echo -n 'password' | base64`. The login page doesn't have this problem.

## Automatic readings

Only the administrator sees and changes `BYD_CACHE_SECONDS` and `BYD_MQTT` in Settings.

| Variable | Built-in | Description |
|---|---|---|
| `BYD_POLL_MINUTES` | `30` | How often the car is checked in the background, from 0 to 1440 minutes. `0` turns it off. During a charge or trip it becomes 5 minutes. On Vercel it can't go below 5, the interval of the cron job. For anyone who isn't the owner, the minimum is 15 |
| `BYD_CACHE_SECONDS` | `300` | How long a full reading can be reused |
| `BYD_MQTT` | `1` | BYD's notifications (MQTT). On Vercel, only during each reading |
| `BYD_COLLECTOR` | `1` | Background recording. Turning it off also stops MQTT, and the history then only gets readings made by the Home page |

**Travel Mode** (`BYD_TRAVEL_MODE`) turns off every reading that doesn't come from the **Refresh** button. Each person changes it in Settings, and nowhere else: it is ignored in the environment and in `.env.local`, because History needs to know when it was turned on. See [Travel Mode](usage.md#travel-mode).

**About `BYD_CACHE_SECONDS`:** when the Home page reads the car on opening, it always asks for a new reading, so it ignores this cache. What prevents repeated readings are the [page's rules](usage.md#home-home) and the fixed 10-minute limit on reloading (`RELOAD_READ_MS`, in `home/use-car.ts`). The value only matters for requests without `refresh=1`, such as the **Try again** button after an error. The help text in Settings still says that opening the page uses the cache, which is no longer what the code does.

## Battery and costs

| Variable | Built-in | Description |
|---|---|---|
| `BYD_BATTERY_KWH` | empty | Usable capacity, up to 250 kWh. If empty, it is estimated from the model |
| `BYD_PRICE_KWH` | empty | Default price per kWh. Each trip and charge can have its own in History; this one is for those that don't |
| `BYD_CURRENCY` | `EUR` | `EUR`, `BRL`, `USD` or `GBP` |

The price in Settings applies to the whole history, including old charges, except for the trips and charges you gave their own price in History.

## Other variables

Only in the environment or in `.env.local`, with no field on the page.

| Variable | Description |
|---|---|
| `DASHBOARD_PASSWORD` | Asks for an extra password (HTTP Basic, any user name) before login |
| `NEXT_PUBLIC_CONTACT_URL` | Where the contact links go, for whoever runs their own copy. Without it, they go to the developer. It is fixed when the app is built |
| `BYD_ALLOWED_HOSTS` | Your own domains the dashboard can be opened from, separated by commas. IP addresses, `localhost`, local names (`.local`, `.lan`, `.home`) and the Vercel address don't need it |
| `BYD_KEY_FILE` | On a computer only. Where the key that encrypts passwords is kept. Built-in: `~/.byd-pulse/secret.key`. Don't put it inside the project folder |
| `PORT`, `HTTPS_PORT` | Ports for `npm run secure`. As environment variables only, not in `.env.local` |
| `BYD_BASE_URL` | Address of the BYD server, instead of the region's. Must be `https://` |
| `BYD_APP_VERSION`, `BYD_APP_INNER_VERSION`, `BYD_APP_NAME` | App version and name that the dashboard gives BYD |
| `BYD_SEND_APP_NAME` | `1` sends the app name at login again. For diagnosis only: see [error 1033](byd-cloud.md#login-limits-and-error-1033) |
| `BYD_TBOX_VERSION` | Version of the car's telematics module, sent with readings |
| `BYD_IMEI`, `BYD_IMEI_MD5`, `BYD_MOBILE_MODEL` | Device details that the dashboard gives BYD. The first two only apply to the owner |
| `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID`, `NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID` | Turn on [usage statistics](analytics.md#turn-it-on). All four are needed. They are read when the app is built, so publish again after changing them |

The four Firebase variables are public and go to the browser. The ones from `BYD_APP_VERSION` to `BYD_MOBILE_MODEL` are for diagnosis. The built-in values are in [`config.ts`](../src/lib/byd/config.ts).

## Accounts from other countries

On a computer, the login page lets you choose the region, country, language and time zone. The browser remembers them. The region is the one where the BYD account was created, because an account only exists on that region's server.

Available regions: `eu`, `br`, `mx`, `sg`, `au`, `jp`, `uz`, `no`, `id`, `tr`, `kr`, `in`, `vn`, `sa`, `om` and `kz`. The dashboard has only been used with accounts from Portugal, so expect surprises elsewhere, and please [report them](../CONTRIBUTING.md).

On Vercel these fields are fixed to Portugal, in `DEFAULTS`, in [`login-form.tsx`](../src/components/login-form.tsx). The page unlocks them when `GET /api/auth/login` answers `anyCountry: true`.

## Vercel variables

Only for the dashboard [published on Vercel](vercel.md). `npm run nuvem` prepares them all in the `.env.vercel` file, which is secret and kept out of git. If any is missing, the dashboard answers `503` and says which. With `SUPABASE_URL` set, the dashboard stores its data in Supabase, so don't put it in `.env.local`.

| Variable | Description |
|---|---|
| `SUPABASE_URL` | Address of the project |
| `SUPABASE_SECRET_KEY` | Secret key (`sb_secret_…`) |
| `BYD_SECRET_KEY` | Contents of `~/.byd-pulse/secret.key`. It encrypts everything that goes to Supabase and signs the cookies. **If you change it, the stored data no longer opens** |
| `BYD_OWNER_EMAIL` | BYD account that becomes the owner of an empty dashboard. It is also the only one that sees the [Administration](usage.md#administration-admin) page and the space used in Supabase. On a computer without this variable, Administration belongs to the owner, the first account to sign in |
| `CRON_SECRET` | Secret that cron-job.org sends in `Authorization: Bearer …`. To change it, change it on Vercel, publish again, and change it on cron-job.org |
