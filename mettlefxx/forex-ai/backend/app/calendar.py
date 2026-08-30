"""Economic calendar: keyless feed from Forex Factory (nfs.faireconomy.media).

The feed covers the current week; high-impact events for the pair's currencies
are surfaced in the market details panel.
"""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

import httpx

from .config import CURRENCY_NAMES

_URL = "https://nfs.faireconomy.media/ff_calendar_thisweek.json"
_client = httpx.Client(timeout=12.0, follow_redirects=True,
                       headers={"User-Agent": "Mozilla/5.0 (forex-ai)"})

_cache: dict = {"ts": 0.0, "data": []}


def _parse_dt(s: str) -> datetime:
    if not s:
        return datetime.now(timezone.utc)
    try:
        return datetime.fromisoformat(s)
    except Exception:
        return datetime.now(timezone.utc)


def get_events(symbol: str | None = None) -> list[dict]:
    now = datetime.now(timezone.utc).timestamp()
    if now - _cache["ts"] < 1800 and _cache["data"]:
        events = _cache["data"]
    else:
        try:
            r = _client.get(_URL)
            events = r.json()
            _cache["ts"] = now
            _cache["data"] = events
        except Exception:
            events = _cache["data"]

    out = []
    for e in events:
        try:
            out.append({
                "title": e.get("title", ""),
                "country": e.get("country", ""),
                "date": e.get("date", ""),
                "impact": e.get("impact", ""),
                "forecast": e.get("forecast", ""),
                "previous": e.get("previous", ""),
            })
        except Exception:
            continue

    if symbol:
        base, quote = symbol.split("/")
        rel = {base, quote}
        out = [e for e in out if e["country"] in rel]
        # sort by time, then impact
        out.sort(key=lambda e: (_parse_dt(e["date"]).isoformat(), _impact_rank(e["impact"])))
        out = [e for e in out if _parse_dt(e["date"]) > datetime.now(timezone.utc) - timedelta(hours=2)][:10]
    return out


def _impact_rank(i: str) -> int:
    return {"High": 0, "Medium": 1, "Low": 2, "Holiday": 3}.get(i, 4)


def currency_names():
    return CURRENCY_NAMES
