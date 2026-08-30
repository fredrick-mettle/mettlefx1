"""Honest walk-forward backtester for the signal engine.

Anti-cheating rules
  * Signals are computed as of bar `i` close using ONLY data <= i (no lookahead).
  * Trades open at the NEXT bar's open (intrabar data) or next bar's close
    (close-only data, e.g. ECB reference rates).
  * Stop loss and target are ANCHORED TO THE ENTRY PRICE using the ATR at the
    entry bar — a symmetric 1.5xATR stop and 1.5xATR target. This tests the
    *direction call* cleanly (1:1 gross R:R) instead of letting gap moves
    distort the risk geometry.
  * If a bar's range hits BOTH stop and target, the stop is assumed hit first.
  * On close-only data, exits happen at observed closes (never at assumed exact
    levels), so a gap through the stop books the full worse-than-stop loss.
  * Spread is deducted from every trade.
  * Exits: TP1 or SL, or a max-hold timeout at the bar's close.
"""
from __future__ import annotations

from datetime import datetime, timezone

import pandas as pd

from .config import PAIR_MAP
from .prediction import WARMUP, add_indicators, signal_at

DEFAULT_MAX_HOLD = {"M1": 120, "M5": 96, "M15": 80, "H1": 48, "H4": 24, "D1": 20}

STOP_ATR = 1.5
TARGET_ATR = 1.5


def _iso(ts: float) -> str:
    return datetime.fromtimestamp(ts, tz=timezone.utc).isoformat()


def run_backtest(candles: list[dict], symbol: str, interval: str,
                 spread_pips: float | None = None,
                 max_hold_bars: int | None = None,
                 close_only: bool = False) -> dict:
    meta = PAIR_MAP[symbol]
    pip = meta["pip"]
    spread = spread_pips if spread_pips is not None else float(meta["spread_pips"])
    max_hold = max_hold_bars or DEFAULT_MAX_HOLD.get(interval, 48)

    df = add_indicators(pd.DataFrame(candles))
    n = len(df)
    if n < WARMUP + 20:
        return {"error": f"Not enough history ({n} bars)"}

    trades = []

    for i in range(WARMUP, n - 1):
        pred = signal_at(df, symbol, interval, i)
        direction = pred["direction"]
        if direction == "Neutral":
            continue

        # ---- entry (next bar) + levels anchored to entry, using ATR at entry ----
        entry = float(df["close"].iloc[i + 1]) if close_only else float(df["open"].iloc[i + 1])
        atr_e = float(df["atr"].iloc[i + 1])
        if atr_e <= 0 or entry <= 0:
            continue

        long = direction == "Bullish"
        sl = entry - STOP_ATR * atr_e if long else entry + STOP_ATR * atr_e
        tp1 = entry + TARGET_ATR * atr_e if long else entry - TARGET_ATR * atr_e
        risk_pips = (STOP_ATR * atr_e) / pip

        # ---- walk forward to exit ----
        exit_price = None
        outcome = None
        exit_j = i + 1
        # close-only: entry is at close[i+1], so the first checkable bar is i+2
        start_j = i + 2 if close_only else i + 1
        end_j = min(i + 1 + max_hold, n - 1)

        if start_j > end_j:
            continue

        if close_only:
            for j in range(start_j, end_j + 1):
                c = float(df["close"].iloc[j])
                if (long and c <= sl) or (not long and c >= sl):
                    exit_price, outcome, exit_j = c, "loss", j
                    break
                if (long and c >= tp1) or (not long and c <= tp1):
                    exit_price, outcome, exit_j = c, "win", j
                    break
            else:
                exit_price = float(df["close"].iloc[end_j])
                outcome, exit_j = "timeout", end_j
        else:
            for j in range(start_j, end_j + 1):
                h = float(df["high"].iloc[j])
                l = float(df["low"].iloc[j])
                hit_sl = l <= sl if long else h >= sl
                hit_tp = h >= tp1 if long else l <= tp1
                if hit_sl and hit_tp:  # both in one bar -> assume worst case
                    exit_price, outcome, exit_j = sl, "loss", j
                    break
                if hit_sl:
                    exit_price, outcome, exit_j = sl, "loss", j
                    break
                if hit_tp:
                    exit_price, outcome, exit_j = tp1, "win", j
                    break
            else:
                exit_price = float(df["close"].iloc[end_j])
                outcome, exit_j = "timeout", end_j

        gross_pips = ((exit_price - entry) if long else (entry - exit_price)) / pip
        pnl_pips = gross_pips - spread
        r = pnl_pips / risk_pips

        trades.append({
            "entry_time": _iso(df["time"].iloc[i + 1]),
            "exit_time": _iso(df["time"].iloc[exit_j]),
            "direction": direction,
            "confidence": pred["confidence"],
            "entry": round(entry, meta["prec"]),
            "sl": round(sl, meta["prec"]),
            "tp1": round(tp1, meta["prec"]),
            "exit": round(exit_price, meta["prec"]),
            "outcome": outcome,
            "r": round(r, 3),
            "pips": round(pnl_pips, 2),
            "bars_held": exit_j - (i + 1),
        })

    return _summarise(trades, candles, symbol, interval, spread, max_hold, close_only)


def _summarise(trades: list[dict], candles, symbol, interval, spread, max_hold, close_only):
    meta = PAIR_MAP[symbol]
    n = len(trades)
    wins = sum(1 for t in trades if t["outcome"] == "win")
    losses = sum(1 for t in trades if t["outcome"] == "loss")
    timeouts = sum(1 for t in trades if t["outcome"] == "timeout")

    r_vals = [t["r"] for t in trades]
    pips_vals = [t["pips"] for t in trades]
    total_r = round(sum(r_vals), 3)
    expectancy_r = round(sum(r_vals) / n, 4) if n else None
    avg_pips = round(sum(pips_vals) / n, 2) if n else None

    gross_win = sum(v for v in r_vals if v > 0)
    gross_loss = -sum(v for v in r_vals if v < 0)
    profit_factor = round(gross_win / gross_loss, 2) if gross_loss > 0 else None

    equity = []
    cum, cum_p = 0.0, 0.0
    for t in trades:
        cum += t["r"]
        cum_p += t["pips"]
        equity.append({"time": t["entry_time"], "r": round(cum, 3), "pips": round(cum_p, 2)})

    peak, max_dd, run = 0.0, 0.0, 0.0
    for t in trades:
        run += t["r"]
        peak = max(peak, run)
        max_dd = max(max_dd, peak - run)
    max_dd = round(max_dd, 3)

    avg_hold = round(sum(t["bars_held"] for t in trades) / n, 1) if n else None

    first_close = candles[0]["close"]
    last_close = candles[-1]["close"]
    buy_hold_pct = round((last_close / first_close - 1) * 100, 2) if first_close else None

    by_direction = {}
    for d in ("Bullish", "Bearish"):
        sub = [t for t in trades if t["direction"] == d]
        if not sub:
            continue
        w = sum(1 for t in sub if t["outcome"] == "win")
        l = sum(1 for t in sub if t["outcome"] == "loss")
        to = sum(1 for t in sub if t["outcome"] == "timeout")
        rsub = [t["r"] for t in sub]
        by_direction[d] = {
            "trades": len(sub), "wins": w, "losses": l, "timeouts": to,
            "win_rate": round(w / (w + l) * 100, 1) if (w + l) else None,
            "expectancy_r": round(sum(rsub) / len(rsub), 4),
            "avg_pips": round(sum(t["pips"] for t in sub) / len(sub), 2),
        }

    win_rate = round(wins / (wins + losses) * 100, 1) if (wins + losses) else None
    verdict = _verdict(n, expectancy_r, avg_pips, win_rate, profit_factor)

    return {
        "symbol": symbol,
        "interval": interval,
        "bars": len(candles),
        "period": {"start": _iso(candles[0]["time"]), "end": _iso(candles[-1]["time"])},
        "params": {
            "spread_pips": spread, "max_hold_bars": max_hold, "close_only": close_only,
            "entry": "next bar close" if close_only else "next bar open",
            "stop": f"{STOP_ATR}×ATR anchored to entry",
            "target": f"{TARGET_ATR}×ATR anchored to entry",
            "costs": f"{spread} pips round-trip",
        },
        "metrics": {
            "trades": n, "wins": wins, "losses": losses, "timeouts": timeouts,
            "win_rate": win_rate, "profit_factor": profit_factor,
            "expectancy_r": expectancy_r, "avg_pips": avg_pips,
            "total_r": total_r, "max_drawdown_r": max_dd,
            "avg_hold_bars": avg_hold, "buy_hold_pct": buy_hold_pct,
        },
        "by_direction": by_direction,
        "equity_curve": equity,
        "trades": trades,
        "verdict": verdict,
        "assumptions": [
            "Signals use only data up to each bar (no lookahead); entries fill on the next bar.",
            "Stop and target are 1.5×ATR, anchored to the ENTRY price — a symmetric test of the direction call.",
            "If a single bar touches both stop and target, the stop is assumed hit first (worst case).",
            "Spread is deducted from every trade; slippage beyond spread is not modelled.",
            "Exits are at TP1 or SL, or a max-hold timeout at the bar's close.",
        ] + (["Daily close-only data (ECB reference rates): no intraday path, exits at observed closes; a close beyond the stop books the full loss."] if close_only else []),
    }


def _verdict(n, expectancy_r, avg_pips, win_rate, profit_factor) -> str:
    if n < 20:
        return (f"Sample too small ({n} trades). Run a longer range or a different pair/timeframe "
                "before drawing conclusions.")
    if expectancy_r is None:
        return "Not enough data."
    if expectancy_r > 0.05:
        return (f"Positive expectancy after costs: {avg_pips} pips/trade on average "
                f"(R {expectancy_r}, profit factor {profit_factor}). Encouraging — but verify on "
                "out-of-sample data before trusting it.")
    if expectancy_r < -0.05:
        return (f"No edge after costs: average R {expectancy_r} ({avg_pips} pips/trade). "
                "Spread and whipsaw consume the signal — typical of naive indicator composites.")
    return (f"Roughly break-even after costs (R {expectancy_r}, {avg_pips} pips/trade). "
            "No reliable edge at this spread.")
