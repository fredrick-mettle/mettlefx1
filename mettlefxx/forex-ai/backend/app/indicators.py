"""Technical indicator math in pure pandas/numpy (no compiled ta-lib needed).

Every function takes pandas Series and returns a Series aligned to the same
index, so the results can be sliced back into the candle timeline directly.
"""
import numpy as np
import pandas as pd


def ema(series: pd.Series, period: int) -> pd.Series:
    return series.ewm(span=period, adjust=False).mean()


def sma(series: pd.Series, period: int) -> pd.Series:
    return series.rolling(period).mean()


def rsi(close: pd.Series, period: int = 14) -> pd.Series:
    delta = close.diff()
    gain = delta.clip(lower=0.0)
    loss = (-delta).clip(lower=0.0)
    avg_gain = gain.ewm(alpha=1.0 / period, min_periods=period, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1.0 / period, min_periods=period, adjust=False).mean()
    rs = avg_gain / avg_loss.replace(0.0, np.nan)
    out = 100.0 - 100.0 / (1.0 + rs)
    # neutralise undefined values in the warm-up window
    return out.fillna(50.0)


def macd(close: pd.Series, fast: int = 12, slow: int = 26, signal: int = 9):
    line = ema(close, fast) - ema(close, slow)
    sig = line.ewm(span=signal, adjust=False).mean()
    hist = line - sig
    return line, sig, hist


def bollinger(close: pd.Series, period: int = 20, mult: float = 2.0):
    mid = sma(close, period)
    std = close.rolling(period).std(ddof=0)
    upper = mid + mult * std
    lower = mid - mult * std
    pct_b = (close - lower) / (upper - lower).replace(0.0, np.nan)
    return upper, mid, lower, pct_b


def stochastic(high: pd.Series, low: pd.Series, close: pd.Series,
               k_period: int = 14, d_period: int = 3):
    ll = low.rolling(k_period).min()
    hh = high.rolling(k_period).max()
    denom = (hh - ll).replace(0.0, np.nan)
    k = 100.0 * (close - ll) / denom
    d = k.rolling(d_period).mean()
    return k, d


def atr(high: pd.Series, low: pd.Series, close: pd.Series, period: int = 14) -> pd.Series:
    prev_close = close.shift(1)
    tr = pd.concat([(high - low), (high - prev_close).abs(), (low - prev_close).abs()], axis=1).max(axis=1)
    return tr.ewm(alpha=1.0 / period, adjust=False).mean()


def swing_points(high: pd.Series, low: pd.Series, window: int = 5, lookback: int | None = None):
    """Return (list of (index_position, price) highs, list of lows) using a
    centred window. `lookback` restricts to the most recent N bars."""
    h = high.to_numpy(float)
    l = low.to_numpy(float)
    if lookback:
        h = h[-lookback:]
        l = l[-lookback:]
    highs, lows = [], []
    for i in range(window, len(h) - window):
        if h[i] == h[i - window:i + window + 1].max():
            highs.append((i, float(h[i])))
        if l[i] == l[i - window:i + window + 1].min():
            lows.append((i, float(l[i])))
    return highs, lows


def fibonacci_levels(swing_low: float, swing_high: float) -> dict:
    diff = swing_high - swing_low
    return {
        "0.0": swing_low,
        "0.236": swing_low + 0.236 * diff,
        "0.382": swing_low + 0.382 * diff,
        "0.5": swing_low + 0.5 * diff,
        "0.618": swing_low + 0.618 * diff,
        "0.786": swing_low + 0.786 * diff,
        "1.0": swing_high,
    }


def clamp(x: float, lo: float = -1.0, hi: float = 1.0) -> float:
    return max(lo, min(hi, x))
