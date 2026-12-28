# Usage statistics (Firebase Analytics)

The dashboard can count which pages and buttons are used, with Firebase Analytics, which is Google Analytics 4. It only works if you set it up, and it only counts in a browser after the person there accepts.

## Turn it on

1. In the [Firebase console](https://console.firebase.google.com), open **Project settings → General → Your apps**. If there is no web app (`</>`) yet, create one with Google Analytics on.
2. Copy these four values from `firebaseConfig` to Vercel, in **Settings → Environment Variables**:

   | Variable | Field in `firebaseConfig` |
   |---|---|
   | `NEXT_PUBLIC_FIREBASE_API_KEY` | `apiKey` |
   | `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | `projectId` |
   | `NEXT_PUBLIC_FIREBASE_APP_ID` | `appId` |
   | `NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID` | `measurementId` (starts with `G-`) |

3. Publish again (**Redeploy**). The values are fixed when the app is built.
4. In [Google Analytics](https://analytics.google.com), open **Admin → Data streams**, choose the web stream and **turn Enhanced measurement off**. The dashboard already counts pages. With it on, Google counts them a second time and also records clicks on links and forms by itself.

These values are public: they go to the browser of anyone who opens the dashboard. **A service account key** (the JSON file with `private_key`) is something else. It isn't needed here and must never go into the repository or these variables.

Without all four values, the dashboard asks nothing, loads nothing from Google, and its content security policy (CSP) keeps Google's addresses blocked. To test on a computer, put them in `.env.local` as well. With `npm run dev`, events show up right away in **DebugView**, in Google Analytics.

## Status in Administration

The **Integrations** card says whether everything is working. It combines two checks: the server asks Google whether it accepts the key and the app, and the page sees whether Analytics runs in the administrator's browser.

| Status | What it means |
|---|---|
| Not configured | None of the four variables is set |
| With an error | A variable is missing, or Google refused the configuration. The card says which to fix |
| To be confirmed | Google didn't answer |
| Configured, not tested | The configuration was accepted, but this browser hasn't accepted the statistics |
| Didn't start in this browser | The configuration was accepted, but Analytics didn't run within 10 seconds. It may be a blocker, the network or a fault in the dashboard |
| Events blocked in this browser | Analytics started, but the browser doesn't let it reach Google. Brave's Shields do this |
| Working | Both checks passed, and the browser can reach the address that receives the events |

**Working** doesn't prove that the events arrived: Google doesn't tell the dashboard. You can confirm that under **Realtime** in Google Analytics.

## Consent

Google Analytics stores cookies that the dashboard doesn't need, so Portuguese law (article 5 of Lei n.º 41/2004) requires consent first.

- The question appears after login, with **Decline** and **Accept** looking the same. Until there is an answer, nothing is loaded or sent.
- Google's script is only downloaded after the page has loaded and the browser is free, so that it doesn't slow the page down.
- The answer stays in each browser (`byd-analytics`, in `localStorage`). You can change it in **Settings → Privacy**.
- When you turn it off, sending stops at once, and the `_ga` cookies and the Firebase identifier are deleted from that browser. What was already sent stays in Google Analytics.
- Google signals and ad personalisation are turned off in the code.

## What is sent

Each event also carries the page, with a fixed title and address and no parameters. The title and values are the same in both languages, so the reports aren't split in two. The list is in [`events.ts`](../src/lib/analytics/events.ts).

| Event | When | Parameters |
|---|---|---|
| `page_view` | Opening a page | |
| `login` | Signing in, if this browser had already accepted | `method` |
| `login_failed` | Login refused or without an answer, same condition | `reason` |
| `logout` | Signing out | |
| `car_refresh` | End of a reading of the car asked for by the page | `trigger` (button or on opening), `result` |
| `vehicle_switch` | Changing car | |
| `privacy_toggle` | The eye button | `state` |
| `live_events_open`, `live_events_filter` | Live events panel | `filter` |
| `raw_data_open` | Opening **All data** | `from` |
| `maps_open` | Opening Google Maps | `from` (location, charge or trip) |
| `history_period` | All, month or week | `period` |
| `chart_metric` | km or kWh in the daily chart | `metric` |
| `list_more` | Going to the next page of trips or charges | `list` |
| `charge_map_open` | Opening the map of a charge | |
| `trip_map_open`, `trip_data_open`, `trip_json_open`, `trip_json_copy` | Details of a trip | |
| `price_save` | Giving a trip or charge a price | `item`, `action`, `result` |
| `events_filter`, `events_export` | Events page | `filter` (which one, never the text) |
| `settings_save` | Saving a setting | `setting` (which one, never the value), `action`, `result` |
| `admin_action` | An action in Administration | `action`, `result` |
| `load_error` | A page couldn't get its data | `page` |

Google adds events of its own, such as `session_start`, `first_visit` and `user_engagement`, along with the type of device and browser and an approximate area (city) taken from the IP address.

To see the parameters in the reports, create them as custom dimensions in **Admin → Custom definitions**.

## What is never sent

The number plate, VIN, car's position, e-mail, account identifiers, prices, readings of the car, text typed in searches, and error messages. No code for the person is sent either.

- `clean()` only lets through the parameters **and values** on the list. A value that isn't there is removed, even if the code sends it by mistake. The tests in `tests/analytics.test.mjs` confirm this for every event.
- Links to Google Maps are buttons ([`maps-button.tsx`](../src/components/maps-button.tsx)), not normal links. Enhanced measurement records the address of links that leave the site, and that address has the coordinates in it.

## Add an event

Add it to `EVENTS`, in `events.ts`, with every possible value of each parameter. Call `track("name", { … })` where the action happens, and add it to the table above. Don't use free values.
