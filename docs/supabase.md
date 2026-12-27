# Supabase: tables and data

What the dashboard [published on Vercel](vercel.md) stores in Supabase, what it doesn't, and how to look at what is there. The tables are created by [`supabase/esquema.sql`](../supabase/esquema.sql).

## The four tables

| Table | What it holds | One row is |
|---|---|---|
| `pulse_lines` | The history: readings of the car and events | One reading or one event |
| `pulse_docs` | The current state: accounts, settings, sessions, prices, last reading | One small file |
| `pulse_locks` | Whose turn it is to talk to BYD, or to change the list of people | One reading or change in progress |
| `pulse_attempts` | Recent login attempts | One attempt |

There is no table for trips or charges. They are [worked out from the readings](history.md) every time you open History.

The contents of `pulse_lines` and `pulse_docs` are all in the `body` column, **compressed and encrypted** (AES-256-GCM). On the Supabase site you only see codes, times and sizes.

### `pulse_lines`

It only grows: each reading or event adds a row, and rows are never changed.

| Column | Contents |
|---|---|
| `id` | Sequence number |
| `key` | Code of the file the row belongs to (a car or an event log). It doesn't reveal the name |
| `owner` | The person's random code. It isn't their e-mail |
| `kind` | `h` for a reading of the car, `e` for an event |
| `k` | Identifies the row within the file: the car's time for a reading, or the event's number. Prevents duplicates |
| `body` | The reading or event, encrypted |

What each `body` contains:

- **Reading (`h`)**: time, battery, range, mileage, speed, charging state and power, cabin temperature, GPS position when it was asked for, and BYD's original reply. The fields are listed in [History](history.md#format).
- **Event (`e`)**: time, source, type, summary, what changed and, when useful, what BYD sent. It includes failed readings and changes to settings.

### `pulse_docs`

Each row is replaced when it changes. **Older versions aren't kept.**

| Column | Contents |
|---|---|
| `key` | The file's code |
| `owner` | The person's code, or `-` if it belongs to the whole dashboard |
| `version` | A number that goes up with each save. It tells the servers what changed |
| `body` | The file's name and contents, encrypted. Empty means deleted |
| `updated_at` | Time of the last save |

These are the files:

| File | Contents | Changes |
|---|---|---|
| `users.json` | People and who the owner is | When someone is added or removed, or all of a person's sessions are ended |
| `revoked-sessions.json` | Hashes of sessions ended with **Sign out** | On signing out |
| `cron.json` | Time of the last cron call and the last clean-up | Every 5 minutes |
| `users/<id>/settings.json` | Settings and BYD account, with the password encrypted a second time | On signing in with new details or changing a setting |
| `users/<id>/byd-session` | BYD session, also encrypted twice | At each BYD login |
| `users/<id>/byd-login-block.json` | Pause after a refused login | When BYD refuses a login or accepts one again |
| `users/<id>/vehicles.json` | The account's cars, with VIN and number plate | On signing in with new details, and when the copy gets old |
| `users/<id>/overview-<VIN>.json` | Last full reading: telemetry, position, consumption, charging, services and messages | At each reading |
| `users/<id>/known.json` | Last known value of each field, to tell what changed | At each reading |
| `users/<id>/collector.json` | Next reading, last reading and last error | At each automatic reading |
| `users/<id>/travel.json` | When Travel Mode was on, and the first reading after it | When Travel Mode is turned on or off, and at the next reading |
| `users/<id>/history/<VIN>.trip-prices.json` | The kWh price you gave to each trip | When you change a price |
| `users/<id>/history/<VIN>.charge-prices.json` | The kWh price you gave to each charge | When you change a price |

### `pulse_locks`

| Column | Contents |
|---|---|
| `name` | `byd:` and the person's code, or `byd:people` while the list of people changes |
| `holder` | Random code of whoever has the turn |
| `until` | When it expires, 4 minutes at most |

The row is deleted when the reading or change ends, so it is normal for this table to be empty. If a server stops halfway, the turn frees itself.

### `pulse_attempts`

| Column | Contents |
|---|---|
| `id` | Sequence number |
| `bucket` | `login:`, `byd:` or `join:` (new registrations), followed by `*` (total) or by a hash of the IP address or e-mail |
| `at` | Time of the attempt |

This is there to stop people guessing passwords. A successful login clears the attempts for that IP address or e-mail, but not the total. Rows more than a day old are deleted at the next attempt. The hash doesn't show the IP address, but it isn't encryption: someone with the table could work it out by trying addresses.

## What is stored and what isn't

| Data | Stored? | Where, or why not |
|---|---|---|
| Battery, range, mileage, speed, charging state | Yes | `pulse_lines`, if something changed or an hour has passed |
| GPS position | Yes, when it was asked for | `pulse_lines`. It isn't a continuous track |
| Doors, windows, tyres, climate | Yes | In BYD's original reply, kept with each reading, and in the changes listed in events |
| Consumption worked out by BYD, services, unread messages | Only the latest | `overview-<VIN>.json`, replaced at each full reading |
| Prices per trip and per charge, and settings | Yes | `pulse_docs` |
| BYD password and session | Yes, encrypted | The dashboard needs them to read the car by itself |
| A reading the same as the one before | No | Only a record that the car was checked. The exceptions are readings with a position, and one per hour |
| MQTT notices received during a reading | Yes | `pulse_lines`, as events |
| Trips, charges, consumption, costs and totals | No | Worked out on each request |
| Estimated time of 80% and 100% | No | Worked out in the browser |
| What happens between two readings | No | Nobody is listening. A door opened and closed between readings doesn't show up |
| MQTT notices outside a reading | No | The connection is closed |
| The owner's e-mail and the garage's contacts, in services | No | Removed before saving |
| Session cookies | No | Only hashes of the ones that were ended |
| Page language and the answer about usage statistics | No | They stay in each browser |
| Map images and photo of the car | No | The browser fetches them directly |
| `CRON_SECRET`, `BYD_SECRET_KEY` and the Supabase key | No | They are Vercel variables |

## What Supabase can see

Someone who gets into the Supabase project **can't** read names, e-mails, VINs, positions, battery levels or passwords. They can see:

- how many people, readings and events there are, and the size of each one;
- the time of each reading, event and save;
- when there were login attempts.

They could also delete everything. Encryption protects against reading, not against loss: make [backups](vercel.md#backups).

The contents only open with `BYD_SECRET_KEY`. If you lose it both on the computer and on Vercel, the data can't be recovered.

## Who can get into the tables

- All four tables have Row Level Security on and no access rules. The public key can't read or write anything.
- Only the secret key, kept on Vercel and in your `.env.vercel`, has access.
- The browser never talks to Supabase.

## How long data is kept

| Data | How long |
|---|---|
| Readings of the car | For ever |
| Events | Each person's 20,000 most recent, cleaned up daily |
| Files in `pulse_docs` | Until they are replaced |
| Login attempts | About a day |
| Everything about a removed person | Deleted at once. Their rows in `pulse_docs` stay, with no contents |

Forgetting the account, which can only be done [through the API](api.md#post-apiauthlogout), deletes the password, the session, the list of cars and the last full reading, but keeps the history.

## Space used

The free plan has 500 MB. In **Administration → System**, the **Space used in Supabase** line shows how much is taken, for example "29.9 MB of 500 MB".

- Only the `BYD_OWNER_EMAIL` account sees it, and only on the dashboard published on Vercel.
- It is the size of the whole database, including what an empty project already takes. That is why it is more than the readings and events add up to.
- If it says **Unavailable**, the most likely reason is that the `pulse_db_size` function is missing: run [`supabase/esquema.sql`](../supabase/esquema.sql) again in the SQL Editor. It doesn't delete data.

## Database functions

The dashboard reads the tables directly and writes through these functions, so that each save happens completely or not at all:

| Function | What it does |
|---|---|
| `pulse_save` | Saves files and rows in one go. A repeated row is ignored |
| `pulse_lock`, `pulse_unlock` | Take and release the turn |
| `pulse_attempt`, `pulse_attempts_clear` | Count and clear login attempts |
| `pulse_db_size` | Size of the whole database, for the Administration page |
| `pulse_usage` | Space used by one person, for the Administration page. `npm run nuvem` also uses it to check that the tables exist |
| `pulse_prune` | Deletes old events |
| `pulse_drop_owner` | Deletes a removed person's data |
| `pulse_count` | Counts rows. The dashboard doesn't use it |

There is also a sequence, `pulse_version`, which the `version` numbers come from.

## See what is there

In Supabase's **SQL Editor**, these queries only read:

```sql
-- Readings (h) and events (e): how many there are and how much space they take
select kind, count(*), pg_size_pretty(sum(octet_length(body))) as size
from pulse_lines group by kind;

-- Latest saves
select owner, version, updated_at, octet_length(body) as bytes
from pulse_docs order by updated_at desc limit 10;
```

To see the contents in readable form, run `npm run nuvem -- copia` on the computer. It saves them in `data/backups/`, with the history and positions in plain text, so protect that folder.

Don't change rows by hand. A row that has been changed or swapped no longer opens.
