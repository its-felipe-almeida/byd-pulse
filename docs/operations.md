# Operations

## On Vercel

This is the version in use. There is no server to keep on: cron-job.org calls the dashboard, and the data is in Supabase. How to publish it is in [Publish on Vercel](vercel.md).

| Where to look | What you see |
|---|---|
| [Administration](usage.md#administration-admin) | Whether the scheduler is calling, who uses the dashboard, each person's last check, which recordings have problems, and the last error of yours. Administrator only |
| Administration → **Space used in Supabase** | How close you are to the free plan's 500 MB. Only for the `BYD_OWNER_EMAIL` account |
| Events page | Every reading, change and failure |
| [cron-job.org](https://console.cron-job.org/jobs) | Whether the calls are being made and how they were answered |
| Vercel → project → **Logs** | Server errors, starting with `[byd-pulse]` |
| Supabase → **Table Editor** | Sizes and times. The contents are encrypted |

Make a [backup](vercel.md#backups) every now and then: Supabase's free plan doesn't.

## Keep the server on, on a computer

Recording runs inside the Next.js process. If the server stops, there is no history for that time and it can't be recovered.

Any computer that is always on will do: a Raspberry Pi, a home server, or a VPS with a persistent disk. Run only **one** instance, because the state is in memory and in local files.

If you don't want to keep a computer on, use Vercel with Supabase and an external cron job. It works differently, as explained in [Publish on Vercel](vercel.md).

```bash
npm ci
npm run secure               # builds and starts; phone over HTTPS
```

See [HTTPS and phone access](https.md). To use it only on this computer, `npm run build` and `npm start -- -H 127.0.0.1` are enough.

Always start it from the root of the project, because it looks for the `data/` folder in the current directory. The build needs internet access to get the Google Fonts typefaces, which the dashboard then serves itself.

### Update to a new version

```bash
git pull
npm ci
```

Then stop the process and run `npm run secure` again. The BYD session is kept on disk and reused, so restarting doesn't need a new login while it is still valid.

## Data files

This table is for a computer. On Vercel, each person's same files are in Supabase: see [Supabase: tables and data](supabase.md).

| File | Contents | If it is deleted |
|---|---|---|
| `data/users.json` | Who uses the dashboard | The dashboard refuses to open, so that nobody signs in as owner. Restore it from a backup |
| `data/users/<id>/settings.json` | A person's settings and BYD credentials, with the password encrypted | That person has to sign in again and redo their settings |
| `~/.byd-pulse/secret.key` | The key that opens the passwords. **Outside the project folder** | Everyone has to type their password again. The history stays |
| `data/session.key` | The key that signs the dashboard's sessions | All sessions end after a restart |
| `data/revoked-sessions.json` | Sessions ended with **Sign out**, so that a copy of the cookie can't be used again | Those sessions are valid again until they expire |
| `data/https/` | HTTPS certificate and keys | They are created again, and the phone has to install the certificate again |
| `data/users/<id>/byd-session` | BYD session, encrypted, valid for up to 12 hours | The next access logs in again |
| `data/users/<id>/byd-login-block.json` | Active pause after a refused login | The pause is lost, which may make error 1033 worse |
| `data/users/<id>/vehicles.json` | Last list of cars | It is created again |
| `data/users/<id>/travel.json` | When Travel Mode was on | History may show wrong trips or charges that lump together everything that happened on those days |
| `data/users/<id>/history/<VIN>.jsonl` | Readings of the car, with GPS positions | **The history is lost** |
| `data/users/<id>/history/<VIN>.trip-prices.json` | kWh prices set trip by trip | Trips go back to the price in Settings |
| `data/users/<id>/history/<VIN>.charge-prices.json` | kWh prices set charge by charge | Charges go back to the price in Settings |
| `data/users/<id>/history/events.jsonl` | Event log | The log is lost |
| `data/moved-to-cloud.json` | Marks that the data was sent to Supabase. This computer's dashboard doesn't open while it exists | Two dashboards could talk to BYD at once. Use `npm run nuvem -- voltar` instead |
| `.env.vercel` | Variables and keys for Vercel. **Secret** | `npm run nuvem` creates it again, but with a different cron secret |
| `data/backups/` | Backups, including the one made when moving to several people | Those backups are lost |
| `data/bangcle_tables.bin` | Cipher tables. **Part of the code** | The dashboard can no longer talk to BYD |

Git ignores all of them except `bangcle_tables.bin` and `PYBYD_LICENSE`. At start-up, the server makes sure that only the user running it can read the `data/` folder and `.env.local`.

The event log is cut when it goes over 20 MB, keeping the 20,000 most recent events. The readings file has no limit and grows with use, because it also keeps BYD's full reply.

### Moving from the single-user version

This happens by itself the first time this version starts:

1. The old files are copied to `data/backups/before-multi-user-<date>/`, and the copy is checked.
2. The history, settings and BYD session move to the account that was stored, which becomes the owner of the dashboard. There is no new BYD login, but you have to sign in to the dashboard once.
3. The old files stay where they were, so the previous version still works. If you use it, the readings it records are added the next time this version starts. What this version records doesn't go to the old one.

If it is interrupted, it starts again or finishes at the next start. If you switch the code while `npm run dev` is running, the dashboard asks you to restart the server before it touches the data.

When you no longer need to go back, use **Delete old files** in Administration → People. It deletes them, and also removes the plain-text password from the backup. The history stays in both places.

### Backup

For data on Vercel, use `npm run nuvem -- copia`. For data on a computer, copy the whole `data/` folder. Keep the copy somewhere safe: it holds everyone's routes. The passwords in it are encrypted and don't open without `~/.byd-pulse/secret.key`. Keep that key somewhere else, or don't keep it: without it, each person only has to type their password again. For data on Vercel, though, you do need the key: without it nothing in Supabase opens.

To change machine: turn off the old server, copy the `data/` folder (and the key, so nobody has to sign in to BYD again), and only then start the new one. Don't leave both running with the same account.

## Security and privacy

- Every page and route needs a session, checked in [`src/proxy.ts`](../src/proxy.ts). Only the public page, the login page, the page that explains how to install the app, the language choice, the manifest, the icons and what search engines read (`robots.txt`, `sitemap.xml` and the pictures for shared links) are public. `/api/cron` asks for its own secret.
- The cookie holds an expiry date, the person's code and a signature. It has no credentials. **Sign out** cancels it on the server and, on a computer, closes real-time connections within 20 seconds.
- The first account to sign in becomes the owner. On Vercel, only the `BYD_OWNER_EMAIL` account can be the first. After that, anyone whose BYD account has a car can register, up to 10 accounts in all. When they are taken, new e-mails are refused without BYD being asked.
- Each person can only reach their own car, history, events and settings. The administrator sees people's e-mails, the date they joined, the state and time of their last check, how many cars they have and the space their history takes. They don't see the names, positions or readings of other people's cars.
- **Whoever runs the computer can open everyone's files**, routes included, and the server can decrypt the passwords. On Vercel the same goes for anyone who has `BYD_SECRET_KEY`. People who sign in have to trust whoever runs the dashboard.
- Changing the password ends all of that person's open sessions, and only theirs.
- The dashboard compares the stored password itself. BYD is only asked about a new account or a different password. For existing accounts there can be at most 5 failures per hour for each e-mail and 12 in total, so that nobody can get an account blocked. New registrations have a count of their own: at most 5 failures per hour for each address and 10 in total.
- Login accepts at most 8 failed attempts per address, and 40 in total, every 10 minutes.
- Requests made by other sites are refused on every route, and the dashboard only answers at local addresses or its Vercel address. To use another domain, set `BYD_ALLOWED_HOSTS`.
- The security headers (CSP and others) are in [`next.config.ts`](../next.config.ts). They limit where the page can load content from and where it can send data.
- Connections to BYD always use HTTPS, and MQTT over TLS, with the certificate checked.
- `npm run secure` encrypts the connection on the local network. `npm run dev` and `npm start` on their own use plain HTTP: add `-- -H 127.0.0.1` to limit them to this computer.
- Don't expose the computer's dashboard directly to the internet. For access from outside, use a VPN or the [Vercel](vercel.md#security) version.
- BYD passwords and sessions are stored encrypted (AES-256-GCM), with the key outside the project folder. This protects a copy of the folder: a zip, a backup, a cloud sync. **It doesn't protect** against someone already signed in as this user on the computer, because the server has to open them by itself. On a computer the history isn't encrypted; in Supabase it is. Keep the disk encrypted (FileVault, on a Mac).

**Data the browser sends to others:** maps ask OpenStreetMap for images, which reveals the approximate area shown. People who accept the [usage statistics](analytics.md) send Google the pages and buttons they use, never the car's data. Google Maps links only send the coordinates when you click. The photo of the car may come from a server that BYD points to.

Before you publish screenshots, logs or exports, remove the VIN, number plate, e-mail and coordinates.

## Troubleshooting

### Error 1033, "Network busy"

BYD refused the login. Don't keep trying: wait until the time in the message. Then open the Home page once and press **Refresh**.

If it keeps happening with long pauses in between, BYD may have changed what it expects at login. See if there is news in [pyBYD](https://github.com/jkaberg/pyBYD).

The official app may keep working during this time, because it reuses the session it already has. The causes are in [Login limits](byd-cloud.md#login-limits-and-error-1033).

### Error 3008, credentials refused

- Check the e-mail and password in the official app.
- If you use `.env.local` and the password has `$` or `#`, use `BYD_PASSWORD_BASE64`.
- Check the region: an account only exists on the server where it was created.

### "Recording paused"

BYD refused the last login and there is no stored session. Recording waits so as not to make things worse. With several people, a 1033 for one also holds the background logins of the others until the pause ends. After the pause, open the dashboard or press **Refresh**.

### The car doesn't answer

| Code | Meaning |
|---|---|
| 6002 | Car out of reach, asleep or without signal |
| 6051 | No GPS signal |
| 1008 | BYD's server is busy |
| 1001 | This car doesn't support the function |
| 8002 | The account has no permission for this information |

Try later, or wake the car with the official app.

### Trips or charges are missing

- Check in Administration that you are being recorded (**Recording**), and look at the last error. Each failed check is also on the Events page, for the administrator's own car.
- Check that [Travel Mode](usage.md#travel-mode) isn't on, and wasn't on at the time.
- On Vercel, check that the cron-job.org job is active.
- On a computer, the server may have been stopped, or the computer asleep.
- Trips under 0.5 km and charges under 1% are ignored.
- With the car parked, it is checked every 30 minutes. A short trip between two checks is found from the odometer, but with approximate times and few GPS points.

### MQTT notifications with an error

On a computer, the dashboard tries again by itself, waiting 5, 15, 30 and 60 minutes. On Vercel, it tries again at the next reading. Periodic checks keep working without MQTT.

### "The scheduler isn't calling the dashboard"

Only on Vercel. More than 16 minutes have passed without a call from cron-job.org. Open the job there and look at the last answer:

| Answer | What to do |
|---|---|
| Job turned off | Turn it on again. cron-job.org turns it off after many failures in a row |
| `401` | The secret isn't the one on Vercel. Copy it again with `npm run nuvem -- cron` |
| `404` | The address is wrong or `/api/cron` is missing |
| `421` | The address isn't the published dashboard's. See the next section |
| `503` | A variable is missing on Vercel, and the answer says which, or Supabase didn't answer |

### "Address not allowed" (421)

This appears after changing the domain on Vercel. Publish again (**Redeploy**) so the dashboard knows the new address, and update it on cron-job.org.

### "The dashboard's data couldn't be reached" (503)

Supabase didn't answer or refused the key. Check on the Supabase site that the project isn't paused. If the message says that `BYD_SECRET_KEY` isn't the key that encrypted the data, put the one from `~/.byd-pulse/secret.key` back on Vercel.

### Space used in Supabase: "Unavailable"

A function is missing in the database. See [Space used](supabase.md#space-used).

### "The dashboard is already reading the car"

Another reading is in progress, from the cron job or another tab. Try again in a minute.

### Server logs

On a computer, recording messages appear in the console, starting with `[byd-collector]`. The detail is on the Events page, with the **Only errors and alerts** filter.
