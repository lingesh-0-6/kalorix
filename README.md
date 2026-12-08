# Kalorix

Snap a photo of an Indian meal (optionally describe it) and get calories, macros, vitamins and minerals. Track every day, see your history, set goals, and sync across devices.

Built with Next.js, the free Gemini API, and (optionally) Supabase for login and sync.

## Features

- 📷 Photo → dishes, grams, calories, protein/carbs/fat/fiber, iron, calcium, vitamins A/C/B12, sodium, potassium
- ✍️ Optional description ("2 rotis, extra ghee") for better accuracy
- 🍽️ Breakfast / Lunch / Snacks / Dinner
- 🎯 Daily goals with progress bars
- ✏️ Edit grams or meal type, delete entries
- 📅 History: last-7-days chart, every day's meals, load older days
- ☁️ Login + sync across phone and laptop (Supabase). Without it, data is saved on the device.

## 1. Run locally

```bash
npm install
```

Create `.env.local` (copy `.env.example`) and add your Gemini key from https://aistudio.google.com/apikey:

```
GEMINI_API_KEY=your_key
```

```bash
npm run dev
```

Open http://localhost:3000. The app now works fully, saving data on this device.

## 2. Turn on login + sync (Supabase, free)

1. Go to https://supabase.com, sign up, and click **New project**. Pick any name, set a database password, and choose the region closest to you (e.g. Mumbai).
2. Wait about 2 minutes for it to start.
3. **Create the tables:** left sidebar → **SQL Editor** → **New query** → paste everything from `supabase/schema.sql` → **Run**. You should see "Success. No rows returned".
4. **Turn off email confirmation** (simplest for a personal app): **Authentication** → **Sign In / Providers** → **Email** → turn off **Confirm email** → Save.
   (If you leave it on, new users must click a link in their email before signing in. Supabase's free plan only sends a few emails per hour.)
5. **Copy your keys:** click **Connect** at the top (or **Project Settings → API**) and copy:
   - Project URL → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon` / `publishable` key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`

   Add both to `.env.local`:
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ... (or sb_publishable_...)
   ```
   ⚠️ Never use the `service_role` / `secret` key in this app.
6. Restart `npm run dev`. Go to **Goals & Account → Create account**. Any meals already saved on the device are moved into your account automatically.

The top-right badge shows **📱 Local** (device only) or **☁️ Synced** (logged in).

> **Works on blocked networks:** the app never connects to `*.supabase.co` from the browser. All database traffic goes through `/sb/...` on your own site (see `app/sb/[...path]/route.js`), so it works on Jio, Airtel and other networks that block Supabase. To connect directly instead, add `NEXT_PUBLIC_SUPABASE_DIRECT=true`.

> Free-plan note: Supabase pauses a free project after about a week with no activity. If that happens, open the Supabase dashboard and click **Restore**.

## 3. Deploy free (Vercel)

1. Push the project to GitHub (`.env.local` is git-ignored, so your keys stay private).
2. On https://vercel.com: **Add New → Project** → pick the repo.
3. Add **Environment Variables**: `GEMINI_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
4. **Deploy.** Open the `https://….vercel.app` link on your phone.

If you change environment variables later, redeploy (Deployments → ⋯ → Redeploy).

## Project structure

```
app/
  page.js                 main screen: tabs, loading, add/edit/delete actions
  api/analyze/route.js    server: photo → Gemini → clean JSON (tries several models, timeouts)
  sb/[...path]/route.js   server: forwards database/login requests to Supabase (bypasses ISP blocks)
  components/
    Scanner.js            camera/gallery, description, AI result, add to meal
    DaySummary.js         calories vs goal, macro bars, vitamins & minerals
    MealList.js           meals grouped by type, edit/delete
    HistoryView.js        7-day chart, day list, day detail
    ProfileView.js        login/signup, goals
lib/
  nutrients.js            nutrient keys, dates, formatting, maths
  store.js                data layer: same functions for localStorage and Supabase
  supabase.js             Supabase client (off if env vars missing)
supabase/schema.sql       database tables + security rules
```

## Troubleshooting

| Problem | Fix |
|---|---|
| "Database tables are missing" | Run `supabase/schema.sql` in the Supabase SQL Editor |
| "Please confirm your email first" | Click the link in the email, or turn off **Confirm email** (step 2.4) |
| Badge stays 📱 Local after adding keys | Restart `npm run dev`. Variable names must start with `NEXT_PUBLIC_` |
| "Your login expired" | Sign out and sign in again |
| Gemini busy / timeout | Free tier gets busy sometimes. Try again in a few seconds |
