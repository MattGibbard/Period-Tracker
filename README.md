# Bloom

A private period tracker that installs on your phone's home screen (a PWA). It works offline and keeps your data in sync across devices. It runs free on Cloudflare: a Worker serves the app and its API, D1 stores the data, and a cron trigger sends reminders.

## What it does

- **Today:** cycle ring, next period, fertile window, today's log, upcoming and previous periods.
- **Calendar:** month view with periods, predictions, fertile days and ovulation. Tap any past day to log it.
- **Log:** flow, spotting colour, sex, mood, symptoms, cervical mucus, basal temperature, energy, sleep and notes.
- **Pregnancy mode:** start it from Settings (or from Today when a period is late), dated from the first day of your last period. Today shows weeks and days, trimester, due-date countdown, and each week's typical size (a fruit or veg comparison plus length and weight) with a few points on the baby's development and changes for you, for weeks 4 to 42. The log switches to pregnancy symptoms (preset plus your own, each mild, moderate or severe) and notes. Period predictions, the fertile window and period reminders pause, and an optional weekly update push replaces the period reminder. Ending a pregnancy brings period tracking back, and Bloom waits for the first period before predicting again. The cycle spanning the pregnancy is left out of the averages.
- **Add a past period:** enter a start date, length and flow to back-fill your history quickly.
- **Settings:** tracking options, °C/°F, appearance, reminders, discreet notifications, sync status and sign out.
- **Sync:** every change is saved on the device first and sent to the server when online. Changes merge field by field: if one device logs mood and another logs temperature for the same day, both are kept. Only when two devices change the same field does the newer edit win.
- **Dark mode:** follows the phone's light or dark setting, or can be fixed to light or dark per device in Settings.
- **Reminders:** period due (2 days before, 9:00), daily check-in (20:00, skipped if you've already logged that day) and pill (a time you choose). They are sent as web push notifications to every device where reminders are switched on.
- **Sign-in:** one shared passphrase. Each device stays signed in for about a year. Changing the passphrase signs every device out.

Predictions are estimates, not medical advice, and are not a form of contraception.

## Deploy on Cloudflare (free plan)

1. In the Cloudflare dashboard go to **Workers & Pages → Create → Import a repository**, and pick this repository.
2. Use these build settings:
   - Build command: `npm run build`
   - Deploy command: `npx wrangler deploy`
3. Deploy. The first deploy creates the `bloom` D1 database for you, and the app creates its own tables on first use, so there are no migrations to run.
4. In the Worker, go to **Settings → Variables and Secrets → Add**. Choose type **Secret**, name `BLOOM_PASSPHRASE`, and enter the passphrase you want. Save and redeploy if asked.
5. Open the `https://bloom.<your-subdomain>.workers.dev` address and unlock it with your passphrase.

Each push to `main` deploys again automatically.

### Install on iPhone

Open the address in Safari, tap **Share → Add to Home Screen**, then open Bloom from the home screen and sign in. Reminders on iPhone only work from the home-screen app (iOS 16.4 or later). Turn a reminder on in Settings and allow notifications when asked, then use **Send a test notification** to check it.

## Develop locally

```sh
npm install
echo 'BLOOM_PASSPHRASE="something"' > .dev.vars
npm run dev        # builds, then serves on http://localhost:8787 with a local D1
npm test           # cycle maths, push encryption and reminder timing
npm run typecheck
```

## How it fits together

- `src/client/`: the Preact app. `store.ts` holds data in `localStorage` and syncs it. `sw.js` (in `public/`) caches the app for offline use and shows notifications.
- `src/shared/pregnancy.ts`: pregnancy dating and the week-by-week guide (sizes and development).
- `src/shared/cycle.ts`: cycle maths shared by the app and the reminder job. Periods are grouped from logged bleeding days, averages use the last six cycles, and ovulation is estimated 14 days before the next period.
- `src/worker/`: the API (`/api/login`, `/api/sync`, `/api/push/*`), the D1 schema, a dependency-free Web Push sender, and the 15-minute reminder cron. The push keys are generated on first use and kept in D1, so there is nothing else to configure.
