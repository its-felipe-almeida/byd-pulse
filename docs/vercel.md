# Publish on Vercel

With this guide, BYD Pulse is on the internet, without the Mac on and without paying. It needs three services, all on their free plans:

| Service | What it does |
|---|---|
| **Supabase** | Stores the data: readings, events, prices, settings and BYD session |
| **Vercel** | Shows the dashboard and talks to BYD |
| **cron-job.org** | Calls the dashboard every 5 minutes, so it can check the car when it is time |

[How everything communicates](communication.md) explains how the three connect, and [Supabase: tables and data](supabase.md) explains the tables.

The dashboard has been published at <https://bydpulse.vercel.app> since 23 December 2026. Steps 1 to 5 are here in case they are ever needed again.

Use your personal accounts. Allow about 30 minutes.

**Never send anyone** the Supabase key, the `.env.vercel` file or the value of the cron header. Whoever has them can open your data. Don't paste them into chats, not even with Claude.

The `npm run nuvem` command (*nuvem* means cloud) and its options have Portuguese names, and its messages are in Portuguese:

| Command | What it does |
|---|---|
| `npm run nuvem` | Sends the Mac's data to Supabase |
| `npm run nuvem -- vercel` | Copies the variables for Vercel |
| `npm run nuvem -- cron` | Copies the value of the cron header |
| `npm run nuvem -- copia` | Makes a backup of what is in Supabase |
| `npm run nuvem -- voltar` | Brings the data back to the Mac |

## 1. Set up Supabase

1. Open your project in [Supabase](https://supabase.com/dashboard).
2. In the menu on the left, open **SQL Editor**.
3. In the Mac's Terminal, in the BYD Pulse folder, copy the file with the tables:

   ```bash
   pbcopy < supabase/esquema.sql
   ```

4. Paste it into the SQL Editor with Cmd+V and press **Run**. If a warning about destructive operations appears, confirm: the file only touches the dashboard's tables, and you can run it more than once.
5. Open **Connect**, at the top, and copy the project's address. It looks like `https://abcdefgh.supabase.co`.
6. Open **Settings → API Keys**. You need the **Secret key**, which starts with `sb_secret_`. If there isn't one, create it there.

## 2. Send the Mac's data

1. **Stop the dashboard on the Mac**, with Ctrl+C in the window where it is running. It can't be recording while the data is being sent.
2. In the BYD Pulse folder, run:

   ```bash
   npm run nuvem
   ```

3. Paste the project's address and press Enter. Then paste the secret key and press Enter. The key doesn't appear on the screen.

The command encrypts everything on the Mac, sends it, reads back what is now in Supabase and compares it with the Mac's files, character by character. It only says "conferido" (checked) if they match. It shows how many readings, events and prices were sent.

It sends everything the dashboard uses: readings (which trips and charges come from), events, prices per trip and per charge, settings, people, BYD password and BYD session. Only the old copies in `data/backups/` and the files of the single-user version stay behind, because what they hold is already in the current history.

The Mac's files **aren't deleted**. The dashboard on the Mac does stop opening, so that two of them aren't talking to BYD at once.

## 3. Publish on Vercel

1. Copy the variables on the Mac:

   ```bash
   npm run nuvem -- vercel
   ```

2. Open [vercel.com/new](https://vercel.com/new) and connect your **personal** GitHub account, if it isn't already.
3. Choose the `byd-pulse` repository and press **Import**.
4. Open **Environment Variables**, click the first name field and press Cmd+V. Vercel splits the variables by itself. Check that at least these five are there: `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `BYD_SECRET_KEY`, `BYD_OWNER_EMAIL` and `CRON_SECRET`.
5. Press **Deploy** and wait a few minutes.
6. Press **Continue to Dashboard** and copy the address shown under **Domains**, such as `byd-pulse-xxxx.vercel.app`.

If you change the domain later, change `SITE` in [`src/lib/site.ts`](../src/lib/site.ts) too and publish again (**Redeploy**). Until then, the new address answers "Address not allowed".

Open that address and sign in with your BYD app e-mail and password. The password is compared with the one already sent, so signing in doesn't make a new BYD login. Check that History has your trips and charges.

## 4. Connect cron-job.org

1. On the Mac, copy the value of the header:

   ```bash
   npm run nuvem -- cron
   ```

2. In [cron-job.org](https://console.cron-job.org/jobs), press **Create cronjob**.
3. In **URL**, type the dashboard's address followed by `/api/cron`, such as `https://byd-pulse-xxxx.vercel.app/api/cron`.
4. In **Execution schedule**, choose every 5 minutes.
5. In the **Advanced** tab, add a header (**Headers**): name `Authorization` and, as the value, Cmd+V.
6. Press **Test run**. The answer must be **200**. Then save.

Being called every 5 minutes doesn't wake the car every 5 minutes. The dashboard checks it at the interval you have in Settings (30 minutes by default), and only goes to every 5 minutes during a charge or trip.

## 5. Check that it works

After about 35 minutes, open **Administration** in the dashboard. Your own entry should say **Recording**, with the time of the last check and no error. If all is well, the Mac can stay off.

## If BYD refuses the login

BYD accepts logins made from Vercel: this was confirmed on 24 December 2026, after the session that came from the Mac had expired. It could still refuse one some day.

The signs: in Administration, your entry says **Login paused**, or the last error mentions **1033** or **Recording paused**.

What to do:

1. Don't keep trying. The dashboard pauses by itself, and each attempt can make it worse.
2. Wait until the time shown, then press **Refresh** once.
3. If it fails again, [go back to the Mac](#go-back-to-the-mac). Nothing is lost.

## What is different from the Mac

- **BYD's notifications (MQTT).** The dashboard only connects while it reads the car, for a few seconds, instead of always listening. Anything BYD sends between readings isn't recorded.
- **An open page.** It gets no news by itself. It updates when you come back to the tab or press **Refresh**.
- **Code updates.** Every push to `main` is published automatically.

## Limits of the free plans

Checked in December 2026:

- **Vercel Hobby** is for personal use only. If the repository is private, it only publishes commits made with your GitHub account linked to Vercel. If a deployment shows as **Blocked**, check this in [Authentication](https://vercel.com/account/settings/authentication).
- **Supabase Free** has 500 MB. [Administration](supabase.md#space-used) shows how much is used. A project with no activity for a week is paused, but the cron job uses it every day. It has no backups: see the next section.
- **cron-job.org** turns a job off after more than 25 failures in a row. If recording stops, look there first.

## Backups

Every now and then, on the Mac:

```bash
npm run nuvem -- copia
```

This saves the dashboard's data from Supabase in `data/backups/nuvem-<date>/`. The history is readable, the password stays encrypted.

Keep `~/.byd-pulse/secret.key` somewhere safe too. **Without that key nobody can open the data in Supabase**, not even you.

## Go back to the Mac

1. Turn off the job on cron-job.org.
2. On the Mac, run `npm run nuvem -- voltar`. It asks whether the job is off (answer `s` for yes), brings back everything recorded in the meantime and keeps a copy of what was there.
3. Start the dashboard with `npm run dev`.

The data stays in Supabase. To send it again, first delete the dashboard's data there: run `truncate pulse_docs, pulse_lines, pulse_locks, pulse_attempts;` in the SQL Editor. This deletes the history in Supabase, so first make sure the Mac has all of it.

## Security

- Data is encrypted before it leaves the Mac or Vercel. Supabase only sees codes, times and sizes. The key is on Vercel and on your Mac.
- The tables only accept the secret key. Supabase's public key can't read or write anything.
- Only the `BYD_OWNER_EMAIL` account can become the owner of an empty dashboard. After that, anyone whose BYD account has a car can register, up to 10 accounts. You can remove people in Administration → People.
- Anyone who knows the address can open the login page. Attempts are limited. For an extra barrier, add the `DASHBOARD_PASSWORD` variable on Vercel and publish again.
