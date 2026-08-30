import type {
  AlertItem,
  AnalysisResponse,
  BacktestResult,
  CalEvent,
  Pair,
  PredictionRecord,
  Quote,
  Stats,
} from "./types";

// In local dev, /api is proxied to FastAPI via next.config rewrites.
// In production, either FastAPI serves the same-origin /api (single-service
// deploy) or NEXT_PUBLIC_API_URL points at a separately hosted backend.
const BASE = process.env.NEXT_PUBLIC_API_URL || "/api";

async function get<T>(url: string): Promise<T> {
  const res = await fetch(`${BASE}${url}`, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

async function post<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}${url}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const err = await res.text().catch(() => "");
    throw new Error(`Request failed (${res.status}) ${err}`);
  }
  return res.json() as Promise<T>;
}

async function del<T>(url: string): Promise<T> {
  const res = await fetch(`${BASE}${url}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return res.json() as Promise<T>;
}

export const api = {
  pairs: () => get<{ pairs: Pair[]; timeframes: string[]; sessions: any[] }>("/pairs"),
  candles: (symbol: string, interval: string, count = 300) =>
    get<AnalysisResponse>(
      `/candles?symbol=${encodeURIComponent(symbol)}&interval=${interval}&count=${count}`,
    ),
  quote: (symbol: string) =>
    get<Quote>(`/quote?symbol=${encodeURIComponent(symbol)}`),
  calendar: (symbol?: string) =>
    get<{ events: CalEvent[] }>(`/calendar${symbol ? `?symbol=${encodeURIComponent(symbol)}` : ""}`),
  watchlist: () => get<{ symbols: string[] }>("/watchlist"),
  toggleWatchlist: (symbol: string) =>
    post<{ on_watchlist: boolean; watchlist: string[] }>(
      `/watchlist?symbol=${encodeURIComponent(symbol)}`,
    ),
  predictions: (limit = 200) =>
    get<{ predictions: PredictionRecord[] }>(`/predictions?limit=${limit}`),
  savePrediction: (p: Record<string, unknown>) => post<{ id: string }>("/predictions", p),
  resolvePrediction: (id: string, outcome: string) =>
    post<{ ok: boolean; stats: Stats }>(`/predictions/${id}/resolve`, { outcome }),
  stats: () => get<Stats>("/stats"),
  alerts: () => get<{ alerts: AlertItem[] }>("/alerts"),
  createAlert: (symbol: string, direction: string | null) =>
    post<AlertItem>("/alerts", { symbol, direction }),
  deleteAlert: (id: string) => del<{ ok: boolean }>(`/alerts/${id}`),
  settings: () => get<{ api_key_set: boolean; api_key: string }>("/settings"),
  saveSettings: (apiKey: string) => post<{ api_key_set: boolean }>("/settings", { api_key: apiKey }),
  backtest: (symbol: string, interval: string, spread?: number, maxHold?: number) =>
    get<BacktestResult>(
      `/backtest?symbol=${encodeURIComponent(symbol)}&interval=${interval}` +
        (spread != null ? `&spread_pips=${spread}` : "") +
        (maxHold != null ? `&max_hold=${maxHold}` : ""),
    ),
};

export function fmtPrice(v: number | null | undefined, prec = 5): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return v.toFixed(prec);
}

export function fmtNum(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return v.toFixed(digits);
}

export function timeAgo(iso: string): string {
  const t = new Date(iso).getTime();
  const diff = Date.now() - t;
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}
