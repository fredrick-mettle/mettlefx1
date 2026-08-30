export interface Pair {
  symbol: string;
  base: string;
  quote: string;
  name: string;
  pip: number;
  prec: number;
  spread_pips: number;
  group: string;
}

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface Contributor {
  id: string;
  name: string;
  signal: "Bullish" | "Bearish" | "Neutral";
  score: number;
  weight: number;
  detail: string;
}

export interface Prediction {
  direction: "Bullish" | "Bearish" | "Neutral";
  confidence: number;
  score: number;
  entry_zone: { low: number; high: number };
  stop_loss: number;
  tp1: number;
  tp2: number;
  rr_tp1: number;
  rr_tp2: number;
  hold_time: string;
  hold_note: string;
  key_observation: string;
  contributors: Contributor[];
  volatility: { atr: number; atr_pct: number };
  fibonacci: { trend: string | null; levels: Record<string, number> | null };
  swing: { high: number; low: number };
}

export interface IndicatorSeries {
  ema20: (number | null)[];
  ema50: (number | null)[];
  sma50: (number | null)[];
  bb_upper: (number | null)[];
  bb_mid: (number | null)[];
  bb_lower: (number | null)[];
  rsi: (number | null)[];
  macd: (number | null)[];
  macd_signal: (number | null)[];
  macd_hist: (number | null)[];
  stoch_k: (number | null)[];
  stoch_d: (number | null)[];
  atr: (number | null)[];
}

export interface Session {
  name: string;
  city: string;
  open: number;
  close: number;
  tz: string;
  active: boolean;
}

export interface AnalysisResponse {
  symbol: string;
  interval: string;
  candles: Candle[];
  data_source: string;
  simulated: boolean;
  live_intraday: boolean;
  market_open: boolean;
  sessions: Session[];
  prediction: Prediction;
  indicators: IndicatorSeries;
  atr: number;
  atr_pct: number;
}

export interface Quote {
  symbol: string;
  price: number;
  open: number;
  high: number;
  low: number;
  prev_close: number;
  change: number;
  percent_change: number;
  market_open: boolean;
  updated: string;
  source: string;
  simulated: boolean;
  pip: number;
  spread_pips: number;
}

export interface CalEvent {
  title: string;
  country: string;
  date: string;
  impact: string;
  forecast: string;
  previous: string;
}

export interface PredictionRecord {
  id: string;
  symbol: string;
  interval: string;
  direction: string;
  confidence: number;
  entry_low: number;
  entry_high: number;
  stop_loss: number;
  tp1: number;
  tp2: number;
  hold_time: string;
  key_observation: string;
  contributors_json: string;
  created_at: string;
  resolved: number;
  outcome: string | null;
  outcome_at: string | null;
  price_at_creation: number;
}

export interface Stats {
  total_resolved: number;
  hits: number;
  misses: number;
  breakeven: number;
  win_rate: number | null;
  by_direction: Record<string, { total: number; hit: number }>;
}

export interface AlertItem {
  id: string;
  symbol: string;
  direction: string | null;
  created_at: string;
}

export interface BacktestTrade {
  entry_time: string;
  exit_time: string;
  direction: string;
  confidence: number;
  entry: number;
  sl: number;
  tp1: number;
  exit: number;
  outcome: "win" | "loss" | "timeout";
  r: number;
  pips: number;
  bars_held: number;
}

export interface BacktestResult {
  symbol: string;
  interval: string;
  bars: number;
  period: { start: string; end: string };
  params: {
    spread_pips: number;
    max_hold_bars: number;
    close_only: boolean;
    entry: string;
    stop: string;
    target: string;
    costs: string;
  };
  metrics: {
    trades: number;
    wins: number;
    losses: number;
    timeouts: number;
    win_rate: number | null;
    profit_factor: number | null;
    expectancy_r: number | null;
    avg_pips: number | null;
    total_r: number;
    max_drawdown_r: number;
    avg_hold_bars: number | null;
    buy_hold_pct: number | null;
  };
  by_direction: Record<
    string,
    { trades: number; wins: number; losses: number; timeouts: number; win_rate: number | null; expectancy_r: number; avg_pips: number }
  >;
  equity_curve: { time: string; r: number; pips: number }[];
  trades: BacktestTrade[];
  verdict: string;
  assumptions: string[];
  data_source: string;
  close_only: boolean;
}
