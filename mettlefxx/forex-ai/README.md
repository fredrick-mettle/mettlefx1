# Mettlefx — Transparent Forex Technical Analysis

A full-stack web app that shows **live forex charts**, runs **technical analysis** on the price data,
and produces **explainable prediction signals** — direction, confidence, entry/stop/target levels, and
the exact indicator votes that produced the signal. No black box.

> ⚠️ **Educational tool only.** Signals are probabilistic technical-analysis output, **not financial advice**.
> Trading FX on margin carries a high level of risk.

---

## What's inside

| Layer | Tech | Notes |
|---|---|---|
| Frontend | Next.js 14 (App Router) + TailwindCSS + TradingView **Lightweight Charts** | Responsive, dark trading UI |
| Backend | Python **FastAPI** | Indicators + composite scoring engine |
| Data | **Twelve Data** (live intraday), **ECB/Frankfurter** (daily), **Forex Factory** (economic calendar) | Graceful fallback chain, rate-limit friendly |
| Storage | **SQLite** | Prediction history, outcome tracking, watchlist, alerts |

### Repo layout

```
forex-ai/
├── backend/
│   ├── app/
│   │   ├── main.py            # FastAPI routes (+ serves the built frontend)
│   │   ├── prediction.py      # composite scoring engine (transparent)
│   │   ├── indicators.py      # RSI / MACD / EMA / SMA / Bollinger / Stoch / ATR / Fib
│   │   ├── backtest.py        # walk-forward backtester
│   │   ├── data_providers.py  # Twelve Data → Frankfurter → synthetic fallback
│   │   ├── calendar.py        # Forex Factory economic calendar (keyless)
│   │   ├── store.py           # SQLite / Postgres persistence
│   │   └── config.py          # pairs, timeframes, sessions
│   ├── requirements.txt
│   └── forex.db               # created at runtime (SQLite mode)
├── frontend/
│   ├── app/                   # Next.js app (page, layout, globals)
│   ├── components/            # chart, prediction card, market details, history, alerts…
│   └── lib/                   # API client + types
├── Dockerfile                 # single-container deploy (frontend + API)
├── DEPLOY.md                  # free deployment walkthrough
├── .env.example
└── README.md
```

---

## The signal engine (how predictions work)

Every prediction is a **weighted composite** of five classic technical signals, each scored
**−1 (bearish) … +1 (bullish)** and reported individually in the UI:

| Signal | Weight | What it measures |
|---|---|---|
| Trend — EMA 20/50 cross & separation | 30% | Trend direction and strength |
| RSI (14) + divergence | 20% | Momentum extremes & divergences |
| MACD (12,26,9) | 20% | Momentum / histogram direction |
| Bollinger Bands (20,2) | 15% | Mean-reversion / over-extension |
| Stochastic (14,3,3) | 15% | Short-term oscillator extremes |

- **Direction** = sign of the weighted composite (neutral band around zero).
- **Confidence** = f(composite magnitude, indicator agreement, volatility) — capped at 90%, **never claims certainty**.
- **Entry / SL / TP** = ATR(14)-scaled levels with structure awareness; TP1 ≈ 1.5×ATR, TP2 ≈ 3×ATR, so R:R stays sane (~1:1 and ~1:2).
- **Key observation** = the top two indicator votes rendered as plain-language sentences.
- **Fibonacci retracements** drawn from the most recent swing high/low.

### Honesty by design

- A **"Log this prediction"** button saves the signal; the **Prediction log** lets you mark each one
  **hit / miss / breakeven** once it plays out.
- The **Track record** tab shows the running win rate computed *only* from resolved, post-hoc outcomes —
  never cherry-picked.
- A **Backtest** tab replays the exact signal engine over real historical data (up to 27 years of daily
  prices, or ~7 months of H1 bars) with spread deducted on every trade — so the signals are judged by
  their actual track record, not claimed performance. See below.

## Backtesting (does the signal actually have an edge?)

The **Backtest** tab is a walk-forward simulation with anti-cheating rules:

1. **No lookahead** — each signal is computed from data up to bar *i* only; the trade opens on the *next* bar.
2. **Entry-anchored levels** — stop and target are `1.5×ATR`, anchored to the *entry* price (not the signal
   bar), so the test is a clean, symmetric evaluation of the direction call.
3. **Worst-case fills** — if one bar touches both stop and target, the stop is assumed hit first.
   On close-only daily data (ECB), exits book at observed closes, so a gap through the stop records the
   full loss.
4. **Costs included** — spread is deducted from every trade; you can override it per run.
5. **Honest reporting** — win rate, profit factor, expectancy (R), max drawdown, per-direction breakdown,
   a buy-and-hold comparison, and a plain-language verdict (edge / no edge / break-even).

**What it found (Aug 2026, current build):** the naive five-indicator composite shows **no reliable edge
after costs** — win rates cluster near 50%, profit factors near 1.0, and expectancy is ≈0 or negative once
spread is deducted (e.g. EUR/USD H1: −1.96 pips/trade, PF 0.71; EUR/USD D1 2007–2026: +2.1 pips/trade,
PF 1.02 ≈ break-even). That's the expected result for a rule-based indicator mashup, and it's exactly why
the app reports these numbers instead of hiding them.

Data available per pair/timeframe for backtesting:

| Pair | Timeframe | History | Source |
|---|---|---|---|
| EUR/USD, USD/JPY | M1–D1 | ~7 months (5000 bars) | Twelve Data demo |
| EUR/USD, USD/JPY | D1 | ~19 years (2007→now) | Twelve Data demo |
| Any pair | D1 | ~27 years (1999→now) | ECB via Frankfurter |
| Any pair | M1–H4 | needs a Twelve Data key | — |

---

## Data sources & graceful degradation

No API key is required to run the app. The backend tries sources in order and labels what it used:

1. **Twelve Data** (your key, if set) → live intraday for **all** pairs.
2. **Twelve Data demo tier** (keyless) → live intraday for **EUR/USD** and **USD/JPY**, all timeframes.
3. **ECB reference rates via Frankfurter** (keyless) → real **D1** history for every pair.
4. **Synthetic** (deterministic, clearly labelled amber badge) → keeps charts/pipeline alive for the rest.

The UI always shows the source (`● Live · Twelve Data demo`, `● Real daily · ECB`, or
`⚠ Synthetic data`). Add a free **Twelve Data key** (Settings → Data source) to unlock live intraday
for every pair — the free plan allows 8 requests/min and 800/day, which this app comfortably respects
(caching + 15–30s polling, no redundant calls).

Economic calendar comes from Forex Factory's keyless weekly feed, filtered to the pair's currencies
with High/Medium/Low impact tags.

---

## Running locally

### 1. Backend

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

### 2. Frontend

```bash
cd frontend
npm install
npm run dev          # http://localhost:3000
```

The Next.js dev server proxies `/api/*` → `http://127.0.0.1:8000` (see `next.config.mjs`).

### API quick reference

```
GET /api/pairs                      pairs + timeframes + sessions
GET /api/candles?symbol=EUR/USD&interval=H1&count=300
GET /api/quote?symbol=EUR/USD
GET /api/calendar?symbol=EUR/USD
GET /api/backtest?symbol=EUR/USD&interval=H1&spread_pips=0.8&max_hold=48
GET/POST  /api/watchlist            (POST ?symbol=...)
GET/POST  /api/predictions          POST /api/predictions/{id}/resolve
GET /api/stats                      win rate & outcomes
GET/POST/DELETE /api/alerts
GET/POST /api/settings              store a Twelve Data key
```

---

## Deploying (free)

The repo ships deploy-ready: a **`Dockerfile`** builds the frontend (static export) and serves it from
FastAPI — one container, one origin. The backend auto-detects **Postgres** via `DATABASE_URL` (e.g. a
free Neon database) and falls back to SQLite; the frontend talks to same-origin `/api` or to
`NEXT_PUBLIC_API_URL` for two-service deploys.

- **Recommended (simplest):** one free container on **Koyeb** (no card) or **Render** (free tier,
  sleeps after 15 min idle) + optional **Neon** Postgres for persistence.
- **Alternative:** **Vercel** (free) for the frontend + a Koyeb/Render backend, with
  `NEXT_PUBLIC_API_URL` pointing at the backend.

Full step-by-step instructions: see **[DEPLOY.md](./DEPLOY.md)**.

- **Optional ML upgrade:** the engine is intentionally rule-based and explainable; to add an
  LSTM/XGBoost model, drop it in as a 6th contributor with its own weight — the card and confidence
  math already support N contributors.

## Disclaimer

This software is for **educational purposes only**. Nothing here constitutes investment advice,
and no signal is a guarantee of future performance. Forex trading involves substantial risk of loss.
