"""Market data providers with graceful degradation.

Order of preference for a pair + timeframe:
  1. Twelve Data (user key)  -> live intraday + daily, all pairs
  2. Twelve Data (demo key)  -> live intraday + daily for EUR/USD, USD/JPY
  3. Frankfurter (ECB)       -> real daily history, any EUR/... pair
  4. Synthetic               -> deterministic, clearly-labelled fallback so the
                               UI and the prediction pipeline never break.

Every response carries `data_source` and `simulated` flags so the frontend can
label the data honestly.
"""
from __future__ import annotations

import math
import random
import time
from datetime import datetime, timedelta, timezone

import httpx

from .config import DEMO_SYMBOLS, PAIRS, TIMEFRAMES

DEMO_KEY = "demo"
FRANKFURTER = "https://api.frankfurter.dev/v1"

# keyless pair name for frankfurter (ECB publishes daily reference rates for EUR vs others)
# For a pair without EUR we derive a cross via EUR rates.
_ECB_CURRENCIES = {"USD", "JPY", "GBP", "CHF", "AUD", "CAD", "NZD", "EUR"}

_client = httpx.Client(timeout=15.0, follow_redirects=True,
                       headers={"User-Agent": "forex-ai/1.0"})


def _now_utc():
    return datetime.now(timezone.utc)


# --------------------------------------------------------------------------- #
# Twelve Data
# --------------------------------------------------------------------------- #

def _td_time_series(symbol: str, interval: str, size: int, key: str) -> list[dict] | None:
    try:
        r = _client.get("https://api.twelvedata.com/time_series", params={
            "symbol": symbol, "interval": interval, "outputsize": size,
            "apikey": key, "timezone": "UTC",
        })
        d = r.json()
        if d.get("status") != "ok" or not d.get("values"):
            return None
        return d["values"]
    except Exception:
        return None


def _td_quote(symbol: str, key: str) -> dict | None:
    try:
        r = _client.get("https://api.twelvedata.com/quote", params={
            "symbol": symbol, "apikey": key,
        })
        d = r.json()
        if d.get("status") != "ok":
            return None
        return d
    except Exception:
        return None


def _normalise_candles(raw: list[dict], interval: str) -> list[dict]:
    """Twelve Data returns newest-first. Normalise to oldest-first list of dicts."""
    out = []
    for row in reversed(raw):
        try:
            out.append({
                "time": datetime.fromisoformat(row["datetime"]).timestamp(),
                "open": float(row["open"]), "high": float(row["high"]),
                "low": float(row["low"]), "close": float(row["close"]),
                "volume": float(row.get("volume") or 0),
            })
        except Exception:
            continue
    return out


def _interval_minutes(interval: str) -> int:
    m = TIMEFRAMES.get(interval)
    if m is None:
        return 15
    if m.endswith("min"):
        return int(m[:-3])
    if m.endswith("h"):
        return int(m[:-1]) * 60
    return 24 * 60


# --------------------------------------------------------------------------- #
# Frankfurter (ECB daily reference rates)
# --------------------------------------------------------------------------- #

def _frankfurter_history(symbol: str, days: int) -> list[dict] | None:
    """Real daily FX reference rates. Frankfurter is EUR-based."""
    try:
        base, quote = symbol.split("/")
        end = datetime.now(timezone.utc).date()
        start = end - timedelta(days=days)

        if base == "EUR":
            r = _client.get(f"{FRANKFURTER}/{start.isoformat()}..{end.isoformat()}",
                            params={"from": "EUR", "to": quote})
            data = r.json().get("rates", {})
            if not data:
                return None
            out = []
            for day in sorted(data):
                rate = data[day].get(quote)
                if rate is None:
                    continue
                ts = datetime.fromisoformat(day).timestamp()
                prev = out[-1] if out else None
                o = prev["close"] if prev else rate
                out.append({"time": ts, "open": o, "high": max(o, rate),
                            "low": min(o, rate), "close": rate, "volume": 0})
            return out
        else:
            # cross via EUR: EUR/base and EUR/quote
            r = _client.get(f"{FRANKFURTER}/{start.isoformat()}..{end.isoformat()}",
                            params={"from": "EUR", "to": f"{base},{quote}"})
            data = r.json().get("rates", {})
            if not data:
                return None
            out = []
            for day in sorted(data):
                rb = data[day].get(base)
                rq = data[day].get(quote)
                if rb is None or rq is None:
                    continue
                rate = rq / rb  # quote per base
                ts = datetime.fromisoformat(day).timestamp()
                prev = out[-1] if out else None
                o = prev["close"] if prev else rate
                out.append({"time": ts, "open": o, "high": max(o, rate),
                            "low": min(o, rate), "close": rate, "volume": 0})
            return out
    except Exception:
        return None


# --------------------------------------------------------------------------- #
# Synthetic fallback (deterministic, honestly labelled)
# --------------------------------------------------------------------------- #

def _synthetic_candles(symbol: str, interval: str, count: int) -> list[dict]:
    meta = next(p for p in PAIRS if p["symbol"] == symbol)
    seed = int(symbol.replace("/", "").encode().hex(), 16) % 100000
    rng = random.Random(seed + 7 * _interval_minutes(interval))

    # anchor: derive a plausible price from a fixed base per pair
    anchors = {"EUR/USD": 1.158, "USD/JPY": 160.0, "GBP/USD": 1.312, "USD/CHF": 0.868,
               "AUD/USD": 0.664, "USD/CAD": 1.363, "NZD/USD": 0.596,
               "EUR/GBP": 0.845, "EUR/JPY": 185.2, "GBP/JPY": 210.0}
    base = anchors.get(symbol, 1.0)
    minutes = _interval_minutes(interval)
    vol = 0.00055 * base * (minutes / 15) ** 0.5
    if interval == "D1":
        vol = 0.004 * base

    end = _now_utc()
    step = timedelta(minutes=minutes)
    if interval == "D1":
        end = end.replace(hour=21, minute=0, second=0, microsecond=0)
        step = timedelta(days=1)

    start = end - step * count
    ts = start.timestamp()
    price = base * (1 + (rng.random() - 0.5) * 0.01)
    out = []
    for _ in range(count):
        ts += step.total_seconds()
        drift = math.sin(ts / (minutes * 120)) * vol * 2.0
        ret = rng.gauss(drift, vol)
        o = price
        c = max(0.5 * base, o * (1 + ret))
        h = max(o, c) * (1 + rng.random() * vol / base)
        l = min(o, c) * (1 - rng.random() * vol / base)
        out.append({"time": ts, "open": o, "high": h, "low": l, "close": c,
                    "volume": int(rng.random() * 1000)})
        price = c
    return out


# --------------------------------------------------------------------------- #
# Public API
# --------------------------------------------------------------------------- #

def fetch_candles(symbol: str, interval: str, count: int = 300, api_key: str | None = None):
    """Returns (candles, data_source, simulated, live_intraday)."""
    key = (api_key or "").strip() or DEMO_KEY
    is_demo = key == DEMO_KEY

    # 1) Twelve Data (live intraday + daily)
    use_td = (not is_demo) or (symbol in DEMO_SYMBOLS)
    if use_td:
        td = _td_time_series(symbol, TIMEFRAMES[interval], min(count, 5000), key)
        if td:
            candles = _normalise_candles(td, interval)
            if candles:
                return candles, f"Twelve Data {'demo' if is_demo else 'API'}", False, True

    # 2) Frankfurter (real ECB daily reference rates, any pair)
    if interval == "D1":
        fd = _frankfurter_history(symbol, max(count, 60))
        if fd:
            return fd, "ECB (Frankfurter)", False, False

    # 3) Synthetic (deterministic, honestly labelled)
    return _synthetic_candles(symbol, interval, count), "Synthetic (no key)", True, False


def fetch_quote(symbol: str, api_key: str | None = None) -> dict:
    """Live quote if available, else derived from the latest candle."""
    key = (api_key or "").strip() or DEMO_KEY
    is_demo = key == DEMO_KEY
    if (not is_demo) or (symbol in DEMO_SYMBOLS):
        q = _td_quote(symbol, key)
        if q:
            return {
                "symbol": symbol,
                "price": float(q.get("close")),
                "open": float(q.get("open") or q.get("close")),
                "high": float(q.get("high") or q.get("close")),
                "low": float(q.get("low") or q.get("close")),
                "prev_close": float(q.get("previous_close") or q.get("open") or q.get("close")),
                "change": float(q.get("change") or 0.0),
                "percent_change": float(q.get("percent_change") or 0.0),
                "market_open": bool(q.get("is_market_open")),
                "updated": q.get("datetime"),
                "source": f"Twelve Data {'demo' if is_demo else 'API'}",
                "simulated": False,
            }
    candles, src, sim, _ = fetch_candles(symbol, "M5", 60, api_key)
    last = candles[-1]
    prev = candles[-2] if len(candles) > 1 else last
    chg = last["close"] - prev["close"]
    return {
        "symbol": symbol, "price": last["close"],
        "open": candles[0]["open"], "high": max(c["high"] for c in candles),
        "low": min(c["low"] for c in candles), "prev_close": prev["close"],
        "change": chg, "percent_change": chg / prev["close"] * 100 if prev["close"] else 0,
        "market_open": True, "updated": datetime.fromtimestamp(last["time"], tz=timezone.utc).isoformat(),
        "source": src, "simulated": sim,
    }


def market_open(symbol: str) -> bool:
    """Forex is 24/5. True outside the weekend (Fri 21:00 UTC -> Sun 21:00 UTC)."""
    now = _now_utc()
    if now.weekday() >= 5:
        return False
    return True


# --------------------------------------------------------------------------- #
# Long history for backtesting
# --------------------------------------------------------------------------- #

_history_cache: dict = {}


def _frankfurter_full(symbol: str) -> list[dict] | None:
    """Full ECB daily history (1999 -> today) as close-only candles."""
    try:
        base, quote = symbol.split("/")
        end = datetime.now(timezone.utc).date().isoformat()
        start = "1999-01-04"

        if base == "EUR":
            r = _client.get(f"{FRANKFURTER}/{start}..{end}",
                            params={"from": "EUR", "to": quote})
            data = r.json().get("rates", {})
            if not data:
                return None
            out = []
            prev = None
            for day in sorted(data):
                rate = data[day].get(quote)
                if rate is None:
                    continue
                ts = datetime.fromisoformat(day).timestamp()
                o = prev if prev is not None else rate
                out.append({"time": ts, "open": o, "high": rate, "low": rate,
                            "close": rate, "volume": 0})
                prev = rate
            return out
        else:
            r = _client.get(f"{FRANKFURTER}/{start}..{end}",
                            params={"from": "EUR", "to": f"{base},{quote}"})
            data = r.json().get("rates", {})
            if not data:
                return None
            out = []
            prev = None
            for day in sorted(data):
                rb = data[day].get(base)
                rq = data[day].get(quote)
                if rb is None or rq is None:
                    continue
                rate = rq / rb
                ts = datetime.fromisoformat(day).timestamp()
                o = prev if prev is not None else rate
                out.append({"time": ts, "open": o, "high": rate, "low": rate,
                            "close": rate, "volume": 0})
                prev = rate
            return out
    except Exception:
        return None


def fetch_history(symbol: str, interval: str, api_key: str | None = None):
    """Return (candles, source, close_only) for backtesting, or (None, None, False).

    Never returns synthetic data — a backtest on fake prices is meaningless.
    """
    key = (api_key or "").strip() or DEMO_KEY
    cache_key = (symbol, interval, key)
    now = time.time()
    hit = _history_cache.get(cache_key)
    if hit and now - hit["ts"] < 600:
        return hit["candles"], hit["source"], hit["close_only"]

    is_demo = key == DEMO_KEY
    candles = source = None
    close_only = False

    if (not is_demo) or (symbol in DEMO_SYMBOLS):
        td = _td_time_series(symbol, TIMEFRAMES[interval], 5000, key)
        if td:
            candles = _normalise_candles(td, interval)
            if len(candles) >= 120:
                source = f"Twelve Data {'demo' if is_demo else 'API'}"
                close_only = False

    if candles is None and interval == "D1":
        fd = _frankfurter_full(symbol)
        if fd and len(fd) >= 120:
            candles, source, close_only = fd, "ECB (Frankfurter)", True

    _history_cache[cache_key] = {"ts": now, "candles": candles,
                                 "source": source, "close_only": close_only}
    return candles, source, close_only
