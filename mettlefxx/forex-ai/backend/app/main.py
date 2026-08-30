"""FastAPI backend for the forex analysis app.

Endpoints
  GET  /api/pairs                        -> tradable pairs + timeframes
  GET  /api/candles/{symbol}?interval&count&key -> OHLC candles + full analysis
  GET  /api/quote/{symbol}?key           -> live quote / market stats
  GET  /api/calendar?symbol              -> economic calendar events
  GET/POST/DELETE /api/watchlist...
  GET/POST /api/predictions, POST /api/predictions/{id}/resolve
  GET  /api/stats                        -> accuracy tracking
  GET/POST/DELETE /api/alerts...
  GET/POST /api/settings (api key)
"""
from __future__ import annotations

import json
import math
import os

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from . import calendar, data_providers, prediction, store, backtest
from .config import PAIRS, TIMEFRAMES, PAIR_MAP, SESSIONS

app = FastAPI(title="Mettlefx — Technical Analysis API", version="1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

store.init_db()


# --------------------------------------------------------------------------- #
# helpers
# --------------------------------------------------------------------------- #

def _pair_meta(symbol: str) -> dict:
    return PAIR_MAP[symbol]


def _session_state():
    from datetime import datetime, timezone
    now = datetime.now(timezone.utc)
    sessions = []
    for s in SESSIONS:
        open_h, close_h = s["open"], s["close"]
        if open_h < close_h:
            active = open_h <= now.hour < close_h
        else:  # wraps midnight
            active = now.hour >= open_h or now.hour < close_h
        sessions.append({**s, "active": active})
    return sessions


# --------------------------------------------------------------------------- #
# market data
# --------------------------------------------------------------------------- #

@app.get("/api/pairs")
def get_pairs():
    return {
        "pairs": PAIRS,
        "timeframes": list(TIMEFRAMES.keys()),
        "sessions": SESSIONS,
    }


@app.get("/api/candles")
def get_candles(
    symbol: str = Query(...),
    interval: str = Query("H1"),
    count: int = Query(300, ge=60, le=1000),
    key: str | None = Query(None),
):
    if symbol not in PAIR_MAP:
        raise HTTPException(404, f"Unknown pair {symbol}")
    if interval not in TIMEFRAMES:
        raise HTTPException(400, f"Unknown interval {interval}")

    api_key = key or store.get_setting("api_key")

    candles, source, simulated, live_intraday = data_providers.fetch_candles(
        symbol, interval, count, api_key)

    # run the analysis pipeline
    import pandas as pd
    df = pd.DataFrame(candles)
    analysis = prediction.analyze(df, symbol, interval)

    return {
        "symbol": symbol,
        "interval": interval,
        "candles": candles,
        "data_source": source,
        "simulated": simulated,
        "live_intraday": live_intraday,
        "market_open": data_providers.market_open(symbol),
        "sessions": _session_state(),
        **analysis,
    }


@app.get("/api/quote")
def get_quote(symbol: str = Query(...), key: str | None = Query(None)):
    if symbol not in PAIR_MAP:
        raise HTTPException(404, f"Unknown pair {symbol}")
    api_key = key or store.get_setting("api_key")
    q = data_providers.fetch_quote(symbol, api_key)
    meta = _pair_meta(symbol)
    q["pip"] = meta["pip"]
    q["spread_pips"] = meta["spread_pips"]
    return q


@app.get("/api/calendar")
def get_calendar(symbol: str | None = Query(None)):
    return {"events": calendar.get_events(symbol)}


# --------------------------------------------------------------------------- #
# backtesting
# --------------------------------------------------------------------------- #

@app.get("/api/backtest")
def get_backtest(
    symbol: str = Query(...),
    interval: str = Query("H1"),
    spread_pips: float | None = Query(None),
    max_hold: int | None = Query(None, ge=1, le=500),
    key: str | None = Query(None),
):
    """Walk-forward backtest of the signal engine on real historical data."""
    if symbol not in PAIR_MAP:
        raise HTTPException(404, f"Unknown pair {symbol}")
    if interval not in TIMEFRAMES:
        raise HTTPException(400, f"Unknown interval {interval}")

    api_key = key or store.get_setting("api_key")
    candles, source, close_only = data_providers.fetch_history(symbol, interval, api_key)

    if not candles:
        raise HTTPException(
            503,
            f"No real history available for {symbol} {interval}. "
            "Add a Twelve Data key to backtest intraday timeframes on this pair "
            "(or use EUR/USD & USD/JPY, which the keyless demo tier covers).",
        )

    result = backtest.run_backtest(candles, symbol, interval,
                                   spread_pips=spread_pips, max_hold_bars=max_hold,
                                   close_only=close_only)
    if "error" in result:
        raise HTTPException(422, result["error"])

    result["data_source"] = source
    result["close_only"] = close_only
    return result


# --------------------------------------------------------------------------- #
# watchlist
# --------------------------------------------------------------------------- #

@app.get("/api/watchlist")
def watchlist():
    return {"symbols": store.get_watchlist()}


@app.post("/api/watchlist")
def watchlist_add(symbol: str = Query(...)):
    if symbol not in PAIR_MAP:
        raise HTTPException(404, f"Unknown pair {symbol}")
    added = store.toggle_watchlist(symbol)
    return {"symbol": symbol, "on_watchlist": added, "watchlist": store.get_watchlist()}


# --------------------------------------------------------------------------- #
# predictions + track record
# --------------------------------------------------------------------------- #

@app.post("/api/predictions")
def save_prediction(body: dict):
    try:
        pid = store.save_prediction(body)
        return pid
    except Exception as e:
        raise HTTPException(400, str(e))


@app.get("/api/predictions")
def predictions(limit: int = Query(100, le=500)):
    return {"predictions": store.list_predictions(limit)}


@app.post("/api/predictions/{pid}/resolve")
def resolve(pid: str, body: dict):
    outcome = body.get("outcome")
    if outcome not in ("hit", "miss", "breakeven"):
        raise HTTPException(400, "outcome must be hit|miss|breakeven")
    store.resolve_prediction(pid, outcome)
    return {"ok": True, "stats": store.accuracy_stats()}


@app.get("/api/stats")
def stats():
    return store.accuracy_stats()


# --------------------------------------------------------------------------- #
# alerts + settings
# --------------------------------------------------------------------------- #

@app.get("/api/alerts")
def alerts():
    return {"alerts": store.list_alerts()}


@app.post("/api/alerts")
def alert_create(body: dict):
    symbol = body.get("symbol")
    direction = body.get("direction")
    if symbol not in PAIR_MAP:
        raise HTTPException(400, f"Unknown pair {symbol}")
    return store.add_alert(symbol, direction)


@app.delete("/api/alerts/{aid}")
def alert_delete(aid: str):
    store.delete_alert(aid)
    return {"ok": True}


@app.get("/api/settings")
def settings():
    key = store.get_setting("api_key") or ""
    return {"api_key_set": bool(key), "api_key": key}


@app.post("/api/settings")
def settings_save(body: dict):
    key = (body.get("api_key") or "").strip()
    store.set_setting("api_key", key)
    return {"api_key_set": bool(key)}


@app.get("/api/health")
def health():
    return {"ok": True, "service": "mettlefx-backend"}


# --------------------------------------------------------------------------- #
# Serve the compiled frontend (single-service deployment)
# --------------------------------------------------------------------------- #
# When the Next.js app has been built (`next build` -> frontend/out) and copied
# to STATIC_DIR, FastAPI serves it at "/". API routes above take precedence.
_STATIC_DIR = os.environ.get(
    "STATIC_DIR",
    os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "static"),
)

if os.path.isdir(_STATIC_DIR) and os.path.isfile(os.path.join(_STATIC_DIR, "index.html")):
    from fastapi.staticfiles import StaticFiles

    @app.get("/")
    def _index():
        return FileResponse(os.path.join(_STATIC_DIR, "index.html"))

    app.mount("/", StaticFiles(directory=_STATIC_DIR, html=True), name="frontend")
