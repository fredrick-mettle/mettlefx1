"""Transparent, explainable prediction engine.

Rather than a black-box model, we compute a set of well-known technical
signals, score each one on a -1..+1 scale (bearish..bullish), combine them with
explicit weights, and emit *why* each signal voted the way it did. The output is
a structured prediction object with confidence, levels, and a natural-language
rationale.

The engine is split in two layers so it can be reused for backtesting:

  add_indicators(df)   -> computes every indicator column (all causal: a value
                          at bar i depends only on data <= i)
  signal_at(df, ..., i) -> builds the composite signal as of bar i (no lookahead)
  analyze(df, ...)      -> live endpoint wrapper (adds chart series + fib)
"""
from __future__ import annotations

import math

import numpy as np
import pandas as pd

from . import indicators as ta
from .config import HOLD_STYLE, PAIR_MAP

WARMUP = 60  # bars needed before indicators are reliable

# --------------------------------------------------------------------------- #
# Indicators (causal — safe to reuse per-bar in backtests)
# --------------------------------------------------------------------------- #

def add_indicators(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df = df.reset_index(drop=True)

    close = df["close"].astype(float)
    high = df["high"].astype(float)
    low = df["low"].astype(float)

    df["ema20"] = ta.ema(close, 20)
    df["ema50"] = ta.ema(close, 50)
    df["sma50"] = ta.sma(close, 50)
    df["rsi"] = ta.rsi(close, 14)
    macd_line, macd_sig, macd_hist = ta.macd(close)
    df["macd"], df["macd_signal"], df["macd_hist"] = macd_line, macd_sig, macd_hist
    bb_up, bb_mid, bb_low, bb_pctb = ta.bollinger(close)
    df["bb_upper"], df["bb_mid"], df["bb_lower"], df["pct_b"] = bb_up, bb_mid, bb_low, bb_pctb
    stoch_k, stoch_d = ta.stochastic(high, low, close)
    df["stoch_k"], df["stoch_d"] = stoch_k, stoch_d
    df["atr"] = ta.atr(high, low, close, 14)

    # trailing swing window (used for structure-aware stops)
    df["hi60"] = high.rolling(60).max()
    df["lo60"] = low.rolling(60).min()
    return df


# --------------------------------------------------------------------------- #
# Signal definitions (read a specific bar i; default i=-1 == latest)
# --------------------------------------------------------------------------- #

def _sig_trend(df: pd.DataFrame, atr_last: float, i: int = -1) -> dict:
    ema20 = df["ema20"].iloc[i]
    ema50 = df["ema50"].iloc[i]
    close = df["close"].iloc[i]
    prev20 = df["ema20"].iloc[i - 1]
    prev50 = df["ema50"].iloc[i - 1]

    spread = ema20 - ema50
    scale = max(atr_last, 1e-12)
    # normalised separation magnitude (tanh squashes outliers)
    strength = math.tanh(abs(spread) / scale)
    cross_up = prev20 <= prev50 and ema20 > ema50
    cross_dn = prev20 >= prev50 and ema20 < ema50

    if cross_up:
        score, label, detail = 0.9, "Bullish", "EMA20 crossed above EMA50 (golden cross)"
    elif cross_dn:
        score, label, detail = -0.9, "Bearish", "EMA20 crossed below EMA50 (death cross)"
    elif ema20 > ema50:
        score, label = strength, "Bullish"
        detail = f"EMA20 {ema20:.5g} above EMA50 {ema50:.5g} — uptrend intact"
    elif ema20 < ema50:
        score, label = -strength, "Bearish"
        detail = f"EMA20 {ema20:.5g} below EMA50 {ema50:.5g} — downtrend intact"
    else:
        score, label, detail = 0.0, "Neutral", "EMA20 and EMA50 are flat/equal"

    if abs(score) < 0.15:
        label = "Neutral"
    return {"id": "trend", "name": "Trend (EMA 20/50)", "signal": label,
            "score": ta.clamp(score), "weight": 0.30,
            "detail": detail + f" · price vs EMA20: {close - ema20:+.5g}"}


def _sig_rsi(df: pd.DataFrame, i: int = -1) -> dict:
    rsi = float(df["rsi"].iloc[i])
    prev_rsi = float(df["rsi"].iloc[i - 1])

    divergence = _rsi_divergence(df, i)
    if divergence == "bullish":
        return {"id": "rsi", "name": "RSI (14)", "signal": "Bullish", "score": 0.75,
                "weight": 0.20,
                "detail": f"RSI {rsi:.1f} with bullish divergence — momentum turning up"}
    if divergence == "bearish":
        return {"id": "rsi", "name": "RSI (14)", "signal": "Bearish", "score": -0.75,
                "weight": 0.20,
                "detail": f"RSI {rsi:.1f} with bearish divergence — momentum fading"}

    if rsi < 30:
        score = 0.6 + (30 - rsi) / 60.0
        return {"id": "rsi", "name": "RSI (14)", "signal": "Bullish",
                "score": ta.clamp(score), "weight": 0.20,
                "detail": f"RSI {rsi:.1f} oversold (<30) — bounce potential"}
    if rsi > 70:
        score = -(0.6 + (rsi - 70) / 60.0)
        return {"id": "rsi", "name": "RSI (14)", "signal": "Bearish",
                "score": ta.clamp(score), "weight": 0.20,
                "detail": f"RSI {rsi:.1f} overbought (>70) — pullback risk"}
    slope = (rsi - prev_rsi)
    score = ta.clamp(slope / 15.0)
    label = "Bullish" if score >= 0.2 else ("Bearish" if score <= -0.2 else "Neutral")
    return {"id": "rsi", "name": "RSI (14)", "signal": label, "score": score,
            "weight": 0.20, "detail": f"RSI {rsi:.1f} neutral zone — no extreme"}


def _rsi_divergence(df: pd.DataFrame, i: int) -> str | None:
    if i == -1:
        look = df.tail(15)
    else:
        look = df.iloc[max(0, i - 14): i + 1]
    highs, lows = ta.swing_points(look["high"], look["low"], window=2)
    if len(highs) >= 2 and len(lows) >= 2:
        h1, h2 = highs[-2], highs[-1]
        if h2[1] > h1[1] and look["rsi"].iloc[h2[0]] < look["rsi"].iloc[h1[0]]:
            return "bearish"
        l1, l2 = lows[-2], lows[-1]
        if l2[1] < l1[1] and look["rsi"].iloc[l2[0]] > look["rsi"].iloc[l1[0]]:
            return "bullish"
    return None


def _sig_macd(df: pd.DataFrame, i: int = -1) -> dict:
    macd = float(df["macd"].iloc[i])
    sig = float(df["macd_signal"].iloc[i])
    hist = float(df["macd_hist"].iloc[i])
    prev_hist = float(df["macd_hist"].iloc[i - 1])

    if macd > sig and hist > prev_hist:
        return {"id": "macd", "name": "MACD (12,26,9)", "signal": "Bullish",
                "score": 0.7, "weight": 0.20,
                "detail": f"MACD {macd:.5g} above signal {sig:.5g}, histogram rising"}
    if macd < sig and hist < prev_hist:
        return {"id": "macd", "name": "MACD (12,26,9)", "signal": "Bearish",
                "score": -0.7, "weight": 0.20,
                "detail": f"MACD {macd:.5g} below signal {sig:.5g}, histogram falling"}
    if macd > sig:
        return {"id": "macd", "name": "MACD (12,26,9)", "signal": "Bullish",
                "score": 0.4, "weight": 0.20,
                "detail": "MACD above signal line but histogram softening"}
    if macd < sig:
        return {"id": "macd", "name": "MACD (12,26,9)", "signal": "Bearish",
                "score": -0.4, "weight": 0.20,
                "detail": "MACD below signal line but histogram firming"}
    return {"id": "macd", "name": "MACD (12,26,9)", "signal": "Neutral",
            "score": 0.0, "weight": 0.20, "detail": "MACD flat at the signal line"}


def _sig_bollinger(df: pd.DataFrame, i: int = -1) -> dict:
    close = df["close"].iloc[i]
    pct_b = float(df["pct_b"].iloc[i])
    upper = float(df["bb_upper"].iloc[i])
    lower = float(df["bb_lower"].iloc[i])
    width = upper - lower
    mid = float(df["bb_mid"].iloc[i])

    if pct_b > 1.0:
        return {"id": "bollinger", "name": "Bollinger Bands (20,2)", "signal": "Bearish",
                "score": -0.6, "weight": 0.15,
                "detail": f"Price {close:.5g} above upper band {upper:.5g} — stretched, mean-reversion risk"}
    if pct_b < 0.0:
        return {"id": "bollinger", "name": "Bollinger Bands (20,2)", "signal": "Bullish",
                "score": 0.6, "weight": 0.15,
                "detail": f"Price {close:.5g} below lower band {lower:.5g} — stretched, snap-back potential"}
    pos = (close - mid) / (width or 1e-12)
    score = ta.clamp(pos * 1.2)
    label = "Bullish" if score >= 0.2 else ("Bearish" if score <= -0.2 else "Neutral")
    return {"id": "bollinger", "name": "Bollinger Bands (20,2)", "signal": label,
            "score": score, "weight": 0.15,
            "detail": f"Price inside the bands, {close - mid:+.5g} vs mid-band"}


def _sig_stoch(df: pd.DataFrame, i: int = -1) -> dict:
    k = float(df["stoch_k"].iloc[i])
    d = float(df["stoch_d"].iloc[i])
    pk = float(df["stoch_k"].iloc[i - 1])
    pd_ = float(df["stoch_d"].iloc[i - 1])

    if k < 20 and d < 20 and pk <= pd_ and k > d:
        return {"id": "stoch", "name": "Stochastic (14,3,3)", "signal": "Bullish",
                "score": 0.65, "weight": 0.15,
                "detail": f"Stochastic {k:.0f} crossing up in oversold zone"}
    if k > 80 and d > 80 and pk >= pd_ and k < d:
        return {"id": "stoch", "name": "Stochastic (14,3,3)", "signal": "Bearish",
                "score": -0.65, "weight": 0.15,
                "detail": f"Stochastic {k:.0f} crossing down in overbought zone"}
    if k < 20:
        return {"id": "stoch", "name": "Stochastic (14,3,3)", "signal": "Bullish",
                "score": 0.35, "weight": 0.15,
                "detail": f"Stochastic {k:.0f} in oversold territory"}
    if k > 80:
        return {"id": "stoch", "name": "Stochastic (14,3,3)", "signal": "Bearish",
                "score": -0.35, "weight": 0.15,
                "detail": f"Stochastic {k:.0f} in overbought territory"}
    return {"id": "stoch", "name": "Stochastic (14,3,3)", "signal": "Neutral",
            "score": 0.0, "weight": 0.15, "detail": f"Stochastic {k:.0f} mid-range"}


def _signal_list(df: pd.DataFrame, atr_last: float, i: int = -1) -> list[dict]:
    return [
        _sig_trend(df, atr_last, i),
        _sig_rsi(df, i),
        _sig_macd(df, i),
        _sig_bollinger(df, i),
        _sig_stoch(df, i),
    ]


# --------------------------------------------------------------------------- #
# Composite assembly (shared by live + backtest)
# --------------------------------------------------------------------------- #

def signal_at(df: pd.DataFrame, symbol: str, interval: str, i: int = -1,
              swing: tuple[float, float] | None = None) -> dict:
    """Build the structured prediction as of bar `i` (no lookahead).

    `swing` optionally overrides (swing_high, swing_low); otherwise the
    trailing 60-bar window is used.
    """
    meta = PAIR_MAP[symbol]
    price = float(df["close"].iloc[i])
    atr_raw = df["atr"].iloc[i]
    atr_last = float(atr_raw) if (atr_raw is not None and not math.isnan(atr_raw)) else (
        float((df["high"] - df["low"]).tail(14).mean()))
    atr_pct = atr_last / price if price else 0.0

    if swing is not None:
        swing_high, swing_low = swing
    else:
        swing_high = float(df["hi60"].iloc[i])
        swing_low = float(df["lo60"].iloc[i])

    contributors = _signal_list(df, atr_last, i)

    total_w = sum(c["weight"] for c in contributors)
    composite = sum(c["score"] * c["weight"] for c in contributors) / total_w

    if composite >= 0.15:
        direction = "Bullish"
    elif composite <= -0.15:
        direction = "Bearish"
    else:
        direction = "Neutral"

    if direction != "Neutral":
        directional = [c for c in contributors if c["signal"] == direction]
        agreement = len(directional) / len(contributors)
        confidence = 50 + 38 * abs(composite) + 12 * agreement
        if atr_pct < 0.0008:
            confidence -= 5
    else:
        confidence = 50 + 30 * abs(composite)

    confidence = round(max(50.0, min(confidence, 90.0)))

    prec = meta["prec"]
    pip = meta["pip"]

    def rnd(x):
        return round(x, prec)

    if direction == "Bullish":
        entry_low = rnd(price - 0.4 * atr_last)
        entry_high = rnd(price + 0.2 * atr_last)
        struct_sl = swing_low - 0.3 * atr_last
        sl = struct_sl if struct_sl >= price - 2.5 * atr_last else price - 1.5 * atr_last
        sl = min(sl, price - 0.6 * atr_last)
        tp1 = rnd(price + 1.5 * atr_last)
        tp2 = rnd(price + 3.0 * atr_last)
    elif direction == "Bearish":
        entry_low = rnd(price - 0.2 * atr_last)
        entry_high = rnd(price + 0.4 * atr_last)
        struct_sl = swing_high + 0.3 * atr_last
        sl = struct_sl if struct_sl <= price + 2.5 * atr_last else price + 1.5 * atr_last
        sl = max(sl, price + 0.6 * atr_last)
        tp1 = rnd(price - 1.5 * atr_last)
        tp2 = rnd(price - 3.0 * atr_last)
    else:
        entry_low = rnd(price - 0.5 * atr_last)
        entry_high = rnd(price + 0.5 * atr_last)
        sl = rnd(price - 2.0 * atr_last)
        tp1 = rnd(price + 1.5 * atr_last)
        tp2 = rnd(price + 2.5 * atr_last)

    risk = abs(price - sl) or (atr_last * 1.0)
    rr1 = round(abs(tp1 - price) / risk, 2)
    rr2 = round(abs(tp2 - price) / risk, 2)

    hold = HOLD_STYLE.get(interval, "Intraday")
    hold_note = f"{hold} · {interval} timeframe" + (" · high volatility, size down" if atr_pct > 0.006 else "")

    ranked = sorted(contributors, key=lambda c: abs(c["score"] * c["weight"]), reverse=True)
    observation = f"{ranked[0]['detail']}. {ranked[1]['detail']}."

    return {
        "direction": direction,
        "confidence": confidence,
        "score": round(composite, 3),
        "entry_zone": {"low": entry_low, "high": entry_high},
        "stop_loss": sl,
        "tp1": tp1,
        "tp2": tp2,
        "rr_tp1": rr1,
        "rr_tp2": rr2,
        "hold_time": hold,
        "hold_note": hold_note,
        "key_observation": observation,
        "contributors": contributors,
        "volatility": {"atr": round(atr_last, prec), "atr_pct": round(atr_pct * 100, 4)},
        "swing": {"high": swing_high, "low": swing_low},
    }


# --------------------------------------------------------------------------- #
# Live analysis (adds chart indicator series + fibonacci)
# --------------------------------------------------------------------------- #

def analyze(df: pd.DataFrame, symbol: str, interval: str) -> dict:
    df = add_indicators(df)

    # live: use pivot-based swing + fib levels when available
    highs, lows = ta.swing_points(df["high"], df["low"], window=4, lookback=min(120, len(df)))
    fib = {"levels": None, "trend": None}
    swing = None
    if highs and lows:
        last_hi_i, last_lo_i = highs[-1][0], lows[-1][0]
        swing = (highs[-1][1], lows[-1][1])
        if last_hi_i > last_lo_i:
            fib["trend"] = "up"
            fib["levels"] = ta.fibonacci_levels(lows[-1][1], highs[-1][1])
        else:
            fib["trend"] = "down"
            fib["levels"] = ta.fibonacci_levels(highs[-1][1], lows[-1][1])

    prediction = signal_at(df, symbol, interval, -1, swing=swing)
    prediction["fibonacci"] = fib

    price = float(df["close"].iloc[-1])
    atr_last = float(df["atr"].iloc[-1]) if not math.isnan(df["atr"].iloc[-1]) else (
        float((df["high"] - df["low"]).tail(14).mean()))

    def series(col, digits=None):
        out = []
        for v in df[col].tolist():
            if v is None or (isinstance(v, float) and (math.isnan(v) or math.isinf(v))):
                out.append(None)
            else:
                out.append(round(float(v), digits) if digits else float(v))
        return out

    indicator_series = {
        "ema20": series("ema20", 6),
        "ema50": series("ema50", 6),
        "sma50": series("sma50", 6),
        "bb_upper": series("bb_upper", 6),
        "bb_mid": series("bb_mid", 6),
        "bb_lower": series("bb_lower", 6),
        "rsi": series("rsi", 2),
        "macd": series("macd", 6),
        "macd_signal": series("macd_signal", 6),
        "macd_hist": series("macd_hist", 6),
        "stoch_k": series("stoch_k", 2),
        "stoch_d": series("stoch_d", 2),
        "atr": series("atr", 6),
    }

    return {"prediction": prediction, "indicators": indicator_series,
            "atr": round(atr_last, prec_of(symbol)), "atr_pct": round(atr_last / price * 100, 4)}


def prec_of(symbol: str) -> int:
    return PAIR_MAP[symbol]["prec"]
