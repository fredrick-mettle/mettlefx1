# Deploying Mettlefx for free

Mettlefx is a static frontend + a FastAPI backend. For free hosting, the simplest
setup is **one container that serves both** (the backend serves the compiled
frontend and the API on a single origin), plus an **optional free Postgres**
database so your watchlist / prediction log / alerts survive redeploys.

There is no card required on the recommended path (Koyeb), and Render is the
alternative if you prefer it (it may ask for a card).

---

## Option A — One service (recommended, simplest)

You need exactly two free accounts: **GitHub** (for the code) and one of the
container hosts below. A **Neon** Postgres database is optional but recommended
(step 3).

### 1. Push the project to GitHub

1. Create a new **private** repo on GitHub (e.g. `mettlefx`).
2. From this project folder:

   ```bash
   git init
   git add .
   git commit -m "Mettlefx"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/mettlefx.git
   git push -u origin main
   ```

### 2. (Optional) Create a free Postgres database on Neon

1. Go to <https://neon.tech> → sign up (free, no card) → **Create project**.
2. Copy the **connection string** (looks like
   `postgresql://user:password@ep-xxx.aws.neon.tech/neondb?sslmode=require`).
3. Keep it — you'll paste it as an environment variable in step 4.

> Skip this step to run with zero database setup: the app then uses a local
> SQLite file. It works fine, but free hosts use ephemeral disks, so
> watchlist/predictions/alerts will reset on each redeploy.

### 3. Deploy the container

#### Koyeb (free, no card, scale-to-zero)

1. Sign up at <https://www.koyeb.com> (GitHub login works).
2. **Create Service** → choose **Deploy from GitHub** → select the `mettlefx` repo.
3. Koyeb auto-detects the `Dockerfile`. Region: pick the one nearest you.
4. Under **Environment variables**, add (optional):
   - `DATABASE_URL` = your Neon connection string
5. Instance size: **Free**. Click **Deploy**.
6. After ~2–3 minutes you get a URL like `https://mettlefx-xxxx.koyeb.app`.

#### Render (free web service, may ask for a card)

1. Sign up at <https://render.com>.
2. **New → Web Service** → connect the `mettlefx` repo.
3. Render auto-detects the Dockerfile. Set:
   - **Environment variables** (optional): `DATABASE_URL` = Neon connection string
   - Instance type: **Free** (512 MB, 0.1 CPU)
4. **Create Web Service**. You get a URL like `https://mettlefx.onrender.com`.

> **Free-tier note:** Render's free web services **sleep after ~15 min of no
> traffic** and take ~30–60 s to wake on the next visit. Koyeb's free tier also
> scales to zero but wakes fast. For a personal tool this is fine; a paid
> instance removes the sleep.

### 4. Done

Open your app URL. Everything works same-origin: `/api/*` is the backend, `/`
is the app.

**Optionally add a Twelve Data key** in the app's **⚙ Data source** settings to
unlock live intraday data for all pairs (the keyless demo covers EUR/USD +
USD/JPY).

---

## Option B — Two services (Vercel frontend + separate backend)

Use this if you want the frontend on Vercel's CDN.

1. **Backend:** deploy the container on Koyeb/Render as in Option A. Copy its
   public URL (e.g. `https://mettlefx.onrender.com`).
2. **Frontend:** import the repo into Vercel (free Hobby plan). Set the
   environment variable:
   - `NEXT_PUBLIC_API_URL` = `https://mettlefx.onrender.com`
   (Vercel will build the Next.js app; the `output: export` config makes it a
   static export, which Vercel serves for free.)
3. Deploy. The Vercel URL is your frontend; it calls the backend at
   `NEXT_PUBLIC_API_URL`. Make sure the backend has CORS open — it already does
   (`allow_origins=["*"]`).

---

## What's already configured for you

- **`Dockerfile`** — builds the frontend (static export) and runs FastAPI, all in one container.
- **`.dockerignore`** — keeps the image small.
- **`.env.example`** — documents `DATABASE_URL` and `NEXT_PUBLIC_API_URL`.
- **Backend auto-detects Postgres:** set `DATABASE_URL` → Postgres; leave unset → SQLite.
- **Frontend auto-detects the API:** same-origin `/api` by default, or `NEXT_PUBLIC_API_URL` if set.

## Common issues

| Symptom | Fix |
|---|---|
| App loads but charts show "synthetic" | No Twelve Data key set — expected for most pairs. Add one in ⚙ Data source. |
| First request after a while is slow (~30–60 s) | Free-tier cold start (Render/Koyeb). Normal; a paid tier removes it. |
| Data reset after redeploy | You're on SQLite without a `DATABASE_URL`. Add a Neon Postgres. |
| `npm ci` fails in Docker | The lockfile is out of date — run `npm install` locally and push `package-lock.json`. |

## Staying free (limits)

- **Vercel**: 100 GB bandwidth/mo — far more than enough.
- **Koyeb**: 1 free service (scale-to-zero), ~512 MB RAM.
- **Render**: 750 free instance-hours/mo, sleeps after 15 min idle.
- **Neon**: 0.5 GB storage free — plenty for years of predictions.
- **Twelve Data**: 8 req/min, 800 req/day free — the app's 15–30 s polling stays
  well under this.
