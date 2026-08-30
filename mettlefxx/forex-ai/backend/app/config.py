"""Static configuration: tradable pairs, timeframes, sessions, spreads."""

# Pairs available in the app.
# pip     = value of 1 pip in quote currency
# prec    = decimal places to display the price
# spread  = indicative retail spread in pips (used only when a real bid/ask is unavailable)
PAIRS = [
    {"symbol": "EUR/USD", "base": "EUR", "quote": "USD", "name": "Euro / US Dollar", "pip": 0.0001, "prec": 5, "spread_pips": 0.8, "group": "Major"},
    {"symbol": "USD/JPY", "base": "USD", "quote": "JPY", "name": "US Dollar / Japanese Yen", "pip": 0.01, "prec": 3, "spread_pips": 0.9, "group": "Major"},
    {"symbol": "GBP/USD", "base": "GBP", "quote": "USD", "name": "British Pound / US Dollar", "pip": 0.0001, "prec": 5, "spread_pips": 1.2, "group": "Major"},
    {"symbol": "USD/CHF", "base": "USD", "quote": "CHF", "name": "US Dollar / Swiss Franc", "pip": 0.0001, "prec": 5, "spread_pips": 1.4, "group": "Major"},
    {"symbol": "AUD/USD", "base": "AUD", "quote": "USD", "name": "Australian Dollar / US Dollar", "pip": 0.0001, "prec": 5, "spread_pips": 1.1, "group": "Major"},
    {"symbol": "USD/CAD", "base": "USD", "quote": "CAD", "name": "US Dollar / Canadian Dollar", "pip": 0.0001, "prec": 5, "spread_pips": 1.3, "group": "Major"},
    {"symbol": "NZD/USD", "base": "NZD", "quote": "USD", "name": "New Zealand Dollar / US Dollar", "pip": 0.0001, "prec": 5, "spread_pips": 1.6, "group": "Major"},
    {"symbol": "EUR/GBP", "base": "EUR", "quote": "GBP", "name": "Euro / British Pound", "pip": 0.0001, "prec": 5, "spread_pips": 1.5, "group": "Cross"},
    {"symbol": "EUR/JPY", "base": "EUR", "quote": "JPY", "name": "Euro / Japanese Yen", "pip": 0.01, "prec": 3, "spread_pips": 1.6, "group": "Cross"},
    {"symbol": "GBP/JPY", "base": "GBP", "quote": "JPY", "name": "British Pound / Japanese Yen", "pip": 0.01, "prec": 3, "spread_pips": 2.2, "group": "Cross"},
]

PAIR_MAP = {p["symbol"]: p for p in PAIRS}

# Timeframes exposed to the UI  ->  Twelve Data interval codes
TIMEFRAMES = {
    "M1": "1min",
    "M5": "5min",
    "M15": "15min",
    "H1": "1h",
    "H4": "4h",
    "D1": "1day",
}

# Symbols the Twelve Data *demo* key serves (no sign-up needed).
DEMO_SYMBOLS = {"EUR/USD", "USD/JPY"}

# Forex trading sessions (UTC). Times are approximate and DST-agnostic.
SESSIONS = [
    {"name": "Sydney", "city": "Sydney", "open": 21, "close": 6, "tz": "UTC+10"},
    {"name": "Tokyo",   "city": "Tokyo",   "open": 0,  "close": 9,  "tz": "UTC+9"},
    {"name": "London",  "city": "London",  "open": 7,  "close": 16, "tz": "UTC+1"},
    {"name": "New York","city": "New York","open": 12, "close": 21, "tz": "UTC-4"},
]

# Currency -> readable name for the economic calendar
CURRENCY_NAMES = {
    "USD": "US Dollar", "EUR": "Euro", "GBP": "British Pound", "JPY": "Japanese Yen",
    "CHF": "Swiss Franc", "AUD": "Australian Dollar", "CAD": "Canadian Dollar",
    "NZD": "New Zealand Dollar", "CNY": "Chinese Yuan", "All": "Global",
}

# Interval -> suggested holding style
HOLD_STYLE = {
    "M1": "Scalp", "M5": "Scalp", "M15": "Intraday", "H1": "Intraday",
    "H4": "Swing", "D1": "Swing",
}
