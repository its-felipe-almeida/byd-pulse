# Using the dashboard

What each page shows and how to read the values. To change how it behaves, see [Configuration](configuration.md).

## The public page (`/` and `/pt`)

The site's address opens a page that explains BYD Pulse: what it shows, that it is free, how to start, what to know before giving it a BYD password, and that the code is open for anyone to run on their own computer. It says when registration is closed, like the login page. If you are signed in, its buttons open the dashboard instead of asking you to sign in.

It has an address for each language: `/` in English and `/pt` in Portuguese. The dashboard sends you to the one for your [language](#language). A link to `/pt` opens in Portuguese unless you chose English in this browser.

What it shows of the app is of a made-up car. The charts are the app's own: move the mouse or your finger over them to see the details. The logo on the login page and in the sidebar leads there, and so does *About BYD Pulse* at the bottom of every page.

## The demonstration (`/demo`)

Whoever isn't signed in can press *See a demonstration* on the public page and walk through Home, History and Settings as a common user, with a made-up car: about three months of trips and charges up to now, and a charge going on. Opening `/demo` does the same, so it can be shared as a link. If you are signed in, it opens your own car.

A bar at the bottom always says that it is a demonstration, with a button to sign in. The last icon in the menu leaves it, and closing the browser ends it too. Nothing is saved: in Settings only the language and the theme can be changed, and prices in History are refused.

It doesn't take one of the 10 places, and never contacts BYD or anybody's data.

## Signing in and out

Sign in at `/login` with your BYD app e-mail and password. The region, country, language and time zone are filled in for Portugal and locked. On your own computer you can [change them](configuration.md#accounts-from-other-countries). Signing in by mobile phone isn't available.

The first time you sign in, your account is created. There is no separate registration form. On the published dashboard, the public page and the login page say that it is currently open to users in Portugal. The login page has a link to contact the developer from another country. It is only text: nothing checks the country. When there are no places left, they say instead that registration is closed; people who already have an account sign in as usual. See [More than one person](#more-than-one-person).

You stay signed in on that browser for 30 days. Every page except the public one needs you to be signed in, or in the [demonstration](#the-demonstration-demo).

The footer of every page, login included, says that BYD Pulse isn't an official BYD app and who developed it.

**Sign out**, in the menu, ends the session in this browser only. Background recording carries on.

If you change your password in the BYD app, sign out and sign in again with the new one. The dashboard checks it with BYD, stores it for automatic readings, and ends your sessions in other browsers that used the old one. Other people's sessions aren't affected.

## Language

The dashboard is in English and Portuguese. Until you choose, it follows your browser: Portuguese if the browser prefers it, English for everything else.

You can change it in three places: at the top of the public page, at the top of the login page, and in the **Language** card, the first one in Settings. The page changes at once, without reloading or contacting the car. Dates, numbers and prices follow the language too.

This browser remembers the choice for 400 days, even after you sign out. Each person and each device has their own. Clearing the site's cookies takes it back to the browser's language.

Stored events and errors also appear in the language you chose. Some things stay as BYD sends them, in the account's language: messages from the app, recorded services and the text of BYD's own errors. The field names in **All data** aren't translated either.

## More than one person

The first account to sign in becomes the **owner** of the dashboard. The administrator is the `BYD_OWNER_EMAIL` account or, on a computer without that variable, the owner.

After that, anyone can join, with no authorisation: they open the dashboard's address and sign in with their own BYD app e-mail and password. Two things are needed:

- **A car** in that BYD account.
- **A free place.** There are 10 accounts in all, the owner's included. When they are taken, registration closes, and removing someone opens it again.

Each person sees only their own car, history, events and settings.

The administrator can **remove** a person. This deletes their history, settings and password for good, but doesn't ban them: they can register again while there are free places. **Make owner** only appears without `BYD_OWNER_EMAIL`. With it, the administrator can only be changed in that variable.

If you share the address, tell people that their BYD password is stored, encrypted, in the dashboard's data, and that whoever runs the dashboard could technically open it. See [Security](operations.md#security-and-privacy).

If you change the e-mail of your BYD account, sign in with the new one, which takes a free place, and make it the owner. On Vercel, instead of making it the owner, change `BYD_OWNER_EMAIL` and publish again. The new e-mail counts as a different person, so the old history stays with the old account.

## Home (`/home`)

The page shows the last reading the server has straight away (or the last one in the history). It only asks the car for a full reading:

- after each login;
- when you open the app in a new tab, straight on Home;
- when you reload Home and the last check is 10 minutes old or more;
- when you press **Refresh**.

With [Travel Mode](#travel-mode) on, only the **Refresh** button reads the car.

Moving between pages in the app never contacts the car, however long it has been. A reading can take up to 30 seconds, because the car has to wake up and answer. When the last check is more than 10 minutes old, the **Refresh** button gets a yellow dot and outline to suggest pressing it. They go away after you refresh. The page never checks the car periodically.

If BYD refused the last login, the page doesn't contact the car and **Refresh** is disabled until the pause ends. Hover over it to see the time.

Background readings appear when you come back to the tab. On a computer, they appear as they happen while the page is open.

### First screen

- **Last reading at HH:MM:SS** is the time of the last reading, automatic or yours. A parked, sleeping car often answers with the last report it made. In that case you see **Checked at HH:MM:SS · car data from HH:MM**: the first time is when the dashboard asked, the second is the time of the data the car sent.
- **Travel Mode on: only Refresh reads the car**, in yellow, means there are no automatic readings. Press it to open Settings. It takes the place of the next reading.
- **Next reading ≈ HH:MM** is roughly when the next automatic reading will be. On Vercel, it is the first cron call at which the car is due. On a computer, it is the time set on the recording timer. When there is no time to show, it says why:
  - **Automatic reading in progress**: the car is being read now. While the page is visible, it checks by itself whether the reading has finished, five times at most, looking only at the server's copy and never contacting the car;
  - **See the reading from HH:MM**: the time passed while the page was open. Press it to see the stored reading, without contacting the car;
  - **Automatic reading paused**: BYD refused the last login. Press **Refresh**;
  - **Automatic reading stopped**: only on Vercel. cron-job.org isn't calling the dashboard. If you are the administrator, press it to open Administration;
  - **Automatic reading off**: recording or the background check is turned off in Settings.
- **Eye** (at the top): blurs only what identifies the car or you, so you can share your screen or take screenshots. That means the number plate, VIN, purchase date and location (map, coordinates, Google Maps link), plus sensitive fields, by name, in **All data**, in the data received with each event and in the JSON export. Everything else stays visible. This browser remembers the choice.
- **Alerts** next to the time: car unlocked, doors or windows open, tyre or system alerts.
- **Main sentence**: on the road, charging (with the estimated end time) or parked.
- **Time of 80% and 100%** (only while charging): when the battery is expected to get there, with the day if it is after midnight. If the car has a charge limit below 100%, it shows the time for that limit. During a charge there is a reading every 5 minutes. On Vercel, the page shows the newest one when you come back to the tab. If the last reading is more than 20 minutes old, it warns that the estimate is old. Without power or enough data, it shows no time. It is usually close for home charging. In fast charging, the time of 100% is the least certain. See [how it is worked out](history.md#charging-estimate).
- **Estimate charge** (only when not charging): this button shows **If you charged now**, and **Hide estimate** hides it again. It is always hidden when you open or reload the page. It says how long the battery would take to reach 80% and 100%, and at what time, if you plugged in right now. It is there to help you decide whether charging is worth it: it doesn't start or schedule a charge. It uses the power of the **last charge**. To try another, type a value in kW (with a comma or a point) or use **−** and **+**, which step through common powers (2.3, 3.7, 7.4, 11, 22, 50 kW…). The result then says **simulation**, and **Back to the last charge** restores the value. Your value is kept when you hide the estimate, but lost when you reload the page, and changing it never contacts the car. If no last charge is known, the page asks for the power. See [how it is worked out](history.md#when-the-car-isnt-charging).
- **Battery chart**: the last five days, or what there is if less. The lightning bolt means the car charged in that stretch, the route symbol means there was a trip. Move the mouse or your finger along the line to see the day, time and percentage of each reading, and the trip or charge going on then. On a phone the details stay open until you tap outside the chart.
- **Range**: the kilometres left, in large type on the main card, with the battery percentage and bar below. The bar turns yellow at 20% or less if the car isn't charging. If the car doesn't send its range, the card shows the battery.
- **Other cards**: last trip, consumption over the last 50 km, and mileage.

### Details

| Card | Contents |
|---|---|
| Location | GPS position on a map, with a link to Google Maps. When the latest reading has no position, it shows the last known one, says so, and gives the date and time it was recorded |
| Consumption | Overall average and last 50 km, worked out by BYD |
| Where the energy went | Driving, climate, electronics and other, over the last 50 km. The card only appears when BYD sends this split |
| Doors and locks | Doors, locks, boot, bonnet, windows and sentry mode |
| Tyres | Pressure of each tyre, and alerts |
| Climate | Cabin and set temperature, A/C, seats and steering wheel |
| Systems and alerts | Drive system, ABS, ESP, steering, airbags, service, cooling, parking brake |
| Charging | Cable, time to full charge according to BYD, and scheduled charge |
| Recent events | **Unread** messages from the BYD app. Ones already opened on the phone don't appear |
| Maintenance | Services recorded by BYD |
| Vehicle details | Model, number plate, VIN, purchase date |
| All data | Every raw field returned by BYD, with search. [Administrator](#administration-admin) only |

If part of the reading fails, only the matching card shows the error.

### Buttons at the top

Search all data and open the live events panel (both administrator only), and refresh. If the account has more than one car, there is also a car selector.

The dot on the bell shows the connection between the page and the server: green is connected (on Vercel, "Updated on opening"), yellow is connecting, red is no connection.

## History (`/history`)

BYD doesn't keep charges or trips. The dashboard builds that history from its own readings, so it only goes back to the first one.

- **Status bar**: whether the car is being recorded and when it was last checked, or that recording is paused because BYD refused the last login. The administrator also sees the state of BYD's notifications and the last error.
- **Period** (at the top): **All**, **Month** or **Week** (Monday to Sunday), with arrows for the previous and next period and a list of the periods that have trips or charges. It applies to the whole page: totals, charts, tables and map. Each change asks the server for just that period and never contacts BYD.
- **Totals**: distance, energy used, average consumption, energy charged, cost of trips and cost per 100 km.
- **Kilometres or energy per day**: the last 30 days in **All**, or every day of the chosen month or week. Next to it, a summary **by month** (All), **by week** (Month) or **by day** (Week).
- **Battery level**: the last 14 days in **All**, or the chosen period.
- **Charges**: time, percentage, energy, km added, power, AC or DC, cost and place, 10 per page. **Km added** is the range the car gained in that charge. With ≈, it is an estimate from the percentage.
- **Place of a charge**: **See on map** opens a small map under the charge, with its coordinates and a link to Google Maps. **Hide map** closes it. ≈ means the position comes from a nearby reading with the same odometer, so the car hadn't moved. **No location** means the car gave no position while it was parked for that charge. The eye on the Home page also blurs these maps.
- **Trip map**: departure, GPS points along the way, and arrival of the chosen trip. A departure or arrival with ≈ came from a nearby reading with the same odometer (the car didn't move between the two). The line between two points is straight, not the road you took. The details of each trip show its start and destination.
- **Price per trip and per charge**: in the Cost column, press the value to set the kWh price for that trip or charge (a comma works; 0 means free charging). Below the cost you see "this trip", "this charge" or "default". **Use the default** deletes its own price and goes back to the one in Settings. A charge's price doesn't change trips or totals, which only add up the cost of trips.
- **Average speed**: "no readings while moving" means the whole trip happened between two checks, so the real departure time isn't known.
- **Trips**: those in the chosen period, 10 per page. The administrator can also open the **Readings** of each trip, with BYD's raw reply: **BYD's JSON**, **See all as JSON** and **Copy JSON**.

The **≈** sign marks approximate values: times estimated because there was no reading at that exact moment, or the consumption of short trips. The rules are in [History](history.md).

When BYD doesn't answer, the page still opens with the stored data and says there is no connection.

## Events (`/events`)

For the administrator only, with their own car. Other people don't see its icon in the menu nor the bell on Home and History and, if they open the address, go to Home.

Lists what the server received or did, with search, period, source, type, and filters for changes and errors. **See received data**, on each event, shows what BYD sent, and **Export JSON** downloads the filtered events. The file may contain the VIN and the location, so be careful who you share it with.

Each event has a source label, which is also a filter:

| Label | Meaning | Contacts the car? |
|---|---|---|
| **Request to the car** | The dashboard asked BYD's cloud for data: an *Automatic check* (background recording) or a *Requested reading* (opening Home, login or Refresh). An answer from the server's cache never appears here | Yes. It may wake the car and use a little of the 12 V battery |
| **From BYD** | Sent by BYD's cloud over MQTT, usually in reply to a request above | It isn't a new request |
| **From the dashboard** | Connections, errors, settings and saves to the history | No |

A single reading creates several events (the request, BYD's replies and the save to the history). Only the request counts as contacting the car.

BYD sends some times in two fields, hours and minutes (time to full charge, start of a scheduled charge). Events show them as one value, for example **8 h 47 min → 8 h 51 min**, even when only one part changed. A **?** means the other part wasn't recorded.

**An important limit:** BYD doesn't tell the dashboard by itself when a door or lock changes. Something that changes and changes back between two readings may never appear.

## Settings (`/settings`)

Changes are yours only and apply at once, without restarting the server. **Custom** marks a value saved in the dashboard. **Reset to default** goes back to the value in the environment variables or `.env.local`, or to the built-in one.

### Travel Mode

This saves the 12 V battery when the car will be parked for a long time. While it is on, the dashboard never contacts the car by itself: not in the background, not when you sign in, open or reload the Home page, and not during a charge or trip. **Only the Refresh button on the Home page reads the car**, and each press wakes it up.

- It only applies to the person who turns it on and to their car. Other settings stay as they are.
- The Home page shows a yellow notice while it is on, and opens with the last stored reading.
- **What you lose:** trips and charges from that time have less detail or don't appear in History, and their kilometres and costs aren't in the totals. They can't be recovered later.
- When you turn it off, automatic readings start again by themselves: on Vercel, at the next cron call, within 5 minutes; on a computer, within a few seconds.

The rules History follows for that time are in [History](history.md#travel-mode).

### Automatic readings

How often the car is checked in the background, and whether history is recorded. The administrator also sees how long a full reading is reused and BYD's notifications (MQTT). See [Configuration](configuration.md#automatic-readings).

### Language of the pages

The first card. It sets the [language of the pages](#language) in this browser, not the language of the BYD account.

### Theme

Right after the language. Choose **Light**, **Dark** or **System**, which follows your phone or computer and is what everyone starts with. It applies at once, on every page, and only in this browser. The public page and the login page use the same choice, and have a sun or moon button at the top that changes between light and dark.

### App on your phone

Opens the page that [installs the dashboard](#on-a-phone). The card isn't there inside the installed app.

### See without administrator access

For the administrator only, after the app card. Turn it on to see the dashboard as someone who isn't the administrator does, with your own car and data. The server stops sending what the violet shield marks, and Administration and Events don't open.

- It only applies to this browser.
- What you change while it is on is real.
- To go back, turn it off here: the menu shows no sign of it. Signing in, signing out or closing the browser also ends it.

### Privacy

Only appears if [Firebase Analytics](analytics.md) is set up. **Usage statistics** turns the counting of pages and buttons on or off in this browser. It is the same choice the dashboard asks for after login, and it applies at once.

### Support

The last card. **Contact the developer** opens the contact form at [felipealmeida.xyz](https://felipealmeida.xyz/#contact) in a new tab. It stays on the page even if the settings can't be loaded. The dashboard sends nothing along with it. Whoever runs their own copy can [point it to themselves](configuration.md#other-variables).

## Administration (`/admin`)

For the administrator only, with its own icon in the menu, after Settings. Other people don't see the icon and, if they open the address, go to Home.

A **violet shield** marks what only the administrator sees, on every page: the menu icons of Events and Administration, the live events, the search in all data, **All data**, the readings of each trip, the JSON buttons, the data received with each event, the technical settings, and details such as the T-Box version and alert numbers. Other people don't get those options, and the server doesn't send them that data. To check what they see, use [See without administrator access](#see-without-administrator-access).

- **Summary**: registered people, people being recorded now, and free places for new accounts.
- **People**: who has access, since when, how many cars they have, their last check and the space their history takes. **Travel Mode** means that the person turned automatic readings off, not that something is wrong. This is where you [remove someone](#more-than-one-person) and delete the files of the previous version.
- **System**: where the dashboard runs, recordings with problems, and the total size of the readings and events. On Vercel it also shows whether the scheduler is calling, the time of its last call and the [space used in Supabase](supabase.md#space-used). If the recording of your own car fails, the last error appears here.
- **Integrations**: outside services connected to the dashboard. For now, only [Firebase Analytics](analytics.md#status-in-administration). It is checked when you open the page and when you press **Check again**.

The **System** card also has two actions, which only affect the administrator's own account:

- **Test my BYD login** checks that BYD answers for this account. If there is a valid BYD session, it uses it instead of logging in again.
- **Restart my recording** restarts background recording and the MQTT connection. On Vercel, the car is read at the next cron call, within 5 minutes.

The page doesn't show the names, positions or readings of other people's cars.

## On a phone

The pages fit any screen, and you can install the dashboard on your phone. It gets its own icon on the home screen and opens without the browser's bars.

While it isn't installed, Home and the public page, once you scroll it, show a notice with an **Install** button. You can also start from **Settings → App on your phone**, or open `/install`, which works before signing in:

- **Android:** in Chrome, the button installs it. If the browser doesn't offer that, the page shows the steps in its menu.
- **iPhone:** no website can install itself there, so the page shows the three steps in Safari. Sign in again the first time you open the app, because the iPhone keeps it apart from Safari.

Closing the notice hides it for good on Android. On an iPhone it comes back the next time the page loads.

If the dashboard runs on your computer, Android only installs it over [HTTPS](https.md). The app still has to reach the server: it doesn't work offline.

The photo in the range card changes each time you open it.
