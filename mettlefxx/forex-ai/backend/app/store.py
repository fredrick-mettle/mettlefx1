"""Persistence: watchlist, prediction history + outcome tracking, alerts.

Uses SQLite by default (local/dev). If DATABASE_URL is set to a Postgres
connection string (e.g. a free Neon database), the same code talks to Postgres
instead — so data survives redeploys on free hosts with ephemeral filesystems.
"""
from __future__ import annotations

import os
import sqlite3
import threading
import uuid
from datetime import datetime, timezone

DB_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "forex.db"
)
DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()

_lock = threading.Lock()

_SCHEMA = [
    """CREATE TABLE IF NOT EXISTS predictions (
        id TEXT PRIMARY KEY,
        symbol TEXT NOT NULL,
        interval TEXT NOT NULL,
        direction TEXT NOT NULL,
        confidence REAL NOT NULL,
        entry_low REAL, entry_high REAL, stop_loss REAL,
        tp1 REAL, tp2 REAL,
        hold_time TEXT,
        key_observation TEXT,
        contributors_json TEXT,
        created_at TEXT NOT NULL,
        resolved INTEGER DEFAULT 0,
        outcome TEXT,
        outcome_at TEXT,
        price_at_creation REAL
    )""",
    """CREATE TABLE IF NOT EXISTS watchlist (
        symbol TEXT PRIMARY KEY,
        added_at TEXT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS alerts (
        id TEXT PRIMARY KEY,
        symbol TEXT NOT NULL,
        direction TEXT,
        created_at TEXT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT
    )""",
]


def _is_postgres() -> bool:
    return bool(DATABASE_URL) and DATABASE_URL.startswith(("postgres://", "postgresql://"))


def _conn():
    if _is_postgres():
        import psycopg
        from psycopg.rows import dict_row
        con = psycopg.connect(DATABASE_URL, row_factory=dict_row)
        con.autocommit = True
        return con
    con = sqlite3.connect(DB_PATH, check_same_thread=False)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA journal_mode=WAL;")
    return con


def _ph() -> str:
    return "%s" if _is_postgres() else "?"


def init_db():
    with _lock:
        con = _conn()
        for stmt in _SCHEMA:
            con.execute(stmt)
        con.commit()
        con.close()


def _now():
    return datetime.now(timezone.utc).isoformat()


# ---- watchlist ----
def get_watchlist() -> list[str]:
    with _lock:
        con = _conn()
        rows = con.execute("SELECT symbol FROM watchlist ORDER BY added_at ASC").fetchall()
        con.close()
    return [r["symbol"] for r in rows]


def set_watchlist(symbols: list[str]):
    with _lock:
        con = _conn()
        con.execute("DELETE FROM watchlist")
        for s in symbols:
            con.execute(f"INSERT INTO watchlist (symbol, added_at) VALUES ({_ph()}, {_ph()}) "
                        "ON CONFLICT(symbol) DO NOTHING", (s, _now()))
        con.commit()
        con.close()


def toggle_watchlist(symbol: str) -> bool:
    with _lock:
        con = _conn()
        row = con.execute("SELECT 1 FROM watchlist WHERE symbol=%s" % _ph(), (symbol,)).fetchone()
        if row:
            con.execute("DELETE FROM watchlist WHERE symbol=%s" % _ph(), (symbol,))
            added = False
        else:
            con.execute("INSERT INTO watchlist (symbol, added_at) VALUES (%s, %s)" % (_ph(), _ph()),
                        (symbol, _now()))
            added = True
        con.commit()
        con.close()
    return added


# ---- predictions ----
def save_prediction(p: dict) -> dict:
    pid = uuid.uuid4().hex[:12]
    ph = _ph()
    with _lock:
        con = _conn()
        con.execute(
            f"""INSERT INTO predictions
               (id, symbol, interval, direction, confidence, entry_low, entry_high,
                stop_loss, tp1, tp2, hold_time, key_observation, contributors_json,
                created_at, resolved, outcome, outcome_at, price_at_creation)
               VALUES ({','.join([ph] * 18)})""",
            (pid, p["symbol"], p["interval"], p["direction"], p["confidence"],
             p["entry_zone"]["low"], p["entry_zone"]["high"], p["stop_loss"],
             p["tp1"], p["tp2"], p["hold_time"], p["key_observation"],
             p["contributors_json"], _now(), 0, None, None, p.get("price")),
        )
        con.commit()
        con.close()
    return {"id": pid, "created_at": _now()}


def list_predictions(limit: int = 100) -> list[dict]:
    with _lock:
        con = _conn()
        rows = con.execute(
            "SELECT * FROM predictions ORDER BY created_at DESC LIMIT %s" % _ph(), (limit,)).fetchall()
        con.close()
    return [dict(r) for r in rows]


def resolve_prediction(pid: str, outcome: str):
    with _lock:
        con = _conn()
        con.execute("UPDATE predictions SET resolved=1, outcome=%s, outcome_at=%s WHERE id=%s" % (_ph(), _ph(), _ph()),
                    (outcome, _now(), pid))
        con.commit()
        con.close()


def accuracy_stats() -> dict:
    with _lock:
        con = _conn()
        rows = con.execute(
            "SELECT direction, outcome, resolved FROM predictions WHERE resolved=1 AND outcome IN ('hit','miss','breakeven')"
        ).fetchall()
        con.close()

    total = len(rows)
    hits = sum(1 for r in rows if r["outcome"] == "hit")
    misses = sum(1 for r in rows if r["outcome"] == "miss")
    be = sum(1 for r in rows if r["outcome"] == "breakeven")
    win_rate = round(hits / (hits + misses) * 100, 1) if (hits + misses) else None
    by_dir = {}
    for r in rows:
        d = r["direction"]
        by_dir.setdefault(d, {"total": 0, "hit": 0})
        by_dir[d]["total"] += 1
        if r["outcome"] == "hit":
            by_dir[d]["hit"] += 1
    return {"total_resolved": total, "hits": hits, "misses": misses, "breakeven": be,
            "win_rate": win_rate, "by_direction": by_dir}


# ---- alerts ----
def add_alert(symbol: str, direction: str | None) -> dict:
    aid = uuid.uuid4().hex[:12]
    ph = _ph()
    with _lock:
        con = _conn()
        con.execute("INSERT INTO alerts (id, symbol, direction, created_at) VALUES (%s,%s,%s,%s)" % (ph, ph, ph, ph),
                    (aid, symbol, direction, _now()))
        con.commit()
        con.close()
    return {"id": aid, "symbol": symbol, "direction": direction}


def list_alerts() -> list[dict]:
    with _lock:
        con = _conn()
        rows = con.execute("SELECT * FROM alerts ORDER BY created_at DESC").fetchall()
        con.close()
    return [dict(r) for r in rows]


def delete_alert(aid: str):
    with _lock:
        con = _conn()
        con.execute("DELETE FROM alerts WHERE id=%s" % _ph(), (aid,))
        con.commit()
        con.close()


# ---- settings ----
def get_setting(key: str, default: str | None = None) -> str | None:
    with _lock:
        con = _conn()
        row = con.execute("SELECT value FROM settings WHERE key=%s" % _ph(), (key,)).fetchone()
        con.close()
    return row["value"] if row else default


def set_setting(key: str, value: str):
    with _lock:
        con = _conn()
        con.execute(
            "INSERT INTO settings (key, value) VALUES (%s, %s) "
            "ON CONFLICT(key) DO UPDATE SET value=excluded.value" % (_ph(), _ph()),
            (key, value))
        con.commit()
        con.close()
