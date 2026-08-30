"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AlertItem,
  AnalysisResponse,
  Pair,
  PredictionRecord,
  Quote,
  Stats,
} from "@/lib/types";
import { api, fmtPrice } from "@/lib/api";
import TickerTape from "@/components/TickerTape";
import Watchlist from "@/components/Watchlist";
import ChartPanel from "@/components/ChartPanel";
import SubPanels from "@/components/SubPanels";
import PredictionCard from "@/components/PredictionCard";
import MarketDetails from "@/components/MarketDetails";
import HistoryPanel from "@/components/HistoryPanel";
import TrackRecord from "@/components/TrackRecord";
import AlertsPanel from "@/components/AlertsPanel";
import BacktestPanel from "@/components/BacktestPanel";
import SettingsModal from "@/components/SettingsModal";
import DisclaimerBanner from "@/components/DisclaimerBanner";

const DEFAULT_SYMBOL = "EUR/USD";
const DEFAULT_INTERVAL = "H1";

const TIMEFRAMES = ["M1", "M5", "M15", "H1", "H4", "D1"];

interface Toast {
  id: number;
  text: string;
}

export default function Page() {
  const [pairs, setPairs] = useState<Pair[]>([]);
  const [symbol, setSymbol] = useState(DEFAULT_SYMBOL);
  const [interval, setInterval_] = useState(DEFAULT_INTERVAL);

  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const [error, setError] = useState<string | null>(null);

  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [predictions, setPredictions] = useState<PredictionRecord[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);

  const [showEMA, setShowEMA] = useState(true);
  const [showSMA, setShowSMA] = useState(true);
  const [showBB, setShowBB] = useState(true);
  const [showFib, setShowFib] = useState(true);
  const [showLevels, setShowLevels] = useState(true);

  const [tab, setTab] = useState<"history" | "record" | "alerts" | "backtest">("history");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [apiKeySet, setApiKeySet] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const symbolRef = useRef(symbol);
  const intervalRef = useRef(interval);
  const alertsRef = useRef(alerts);
  symbolRef.current = symbol;
  intervalRef.current = interval;
  alertsRef.current = alerts;

  const pair = pairs.find((p) => p.symbol === symbol);

  const pushToast = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 7000);
  }, []);

  // --- initial load ---
  useEffect(() => {
    api.pairs().then((r) => setPairs(r.pairs)).catch(() => {});
    api.watchlist().then((r) => setWatchlist(r.symbols)).catch(() => {});
    api.predictions().then((r) => setPredictions(r.predictions)).catch(() => {});
    api.stats().then(setStats).catch(() => {});
    api.alerts().then((r) => setAlerts(r.alerts)).catch(() => {});
    api.settings().then((s) => {
      setApiKeySet(s.api_key_set);
      setApiKey(s.api_key || "");
    }).catch(() => {});
  }, []);

  // --- analysis loading + polling ---
  const loadAnalysis = useCallback(async () => {
    try {
      const d = await api.candles(symbolRef.current, intervalRef.current, 300);
      setAnalysis(d);
      setError(null);
      // alert matching
      const dir = d.prediction.direction;
      const matched = alertsRef.current.filter(
        (a) => a.symbol === d.symbol && (a.direction === null || a.direction === dir),
      );
      matched.forEach((a) =>
        pushToast(
          `🔔 ${a.symbol}: fresh ${dir} signal (${d.prediction.confidence}% confidence) matched your alert`,
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }, [pushToast]);

  useEffect(() => {
    setAnalysis(null);
    loadAnalysis();
    const ms = intervalRef.current === "M1" ? 15000 : 30000;
    const id = setInterval(loadAnalysis, ms);
    return () => clearInterval(id);
  }, [symbol, interval, loadAnalysis]);

  // --- quotes: selected pair + ticker ---
  useEffect(() => {
    let live = true;
    const load = () => {
      api.quote(symbol).then((q) => live && setQuote(q)).catch(() => {});
      Promise.all(pairs.map((p) => api.quote(p.symbol).catch(() => null))).then((qs) => {
        if (!live) return;
        const map: Record<string, Quote> = {};
        qs.forEach((q, i) => {
          if (q) map[pairs[i].symbol] = q;
        });
        setQuotes(map);
      });
    };
    load();
    const id = setInterval(load, 20000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [symbol, pairs]);

  // --- history / stats refresh ---
  const reloadHistory = useCallback(() => {
    api.predictions().then((r) => setPredictions(r.predictions)).catch(() => {});
    api.stats().then(setStats).catch(() => {});
  }, []);

  async function toggleWatchlist(sym: string) {
    try {
      const r = await api.toggleWatchlist(sym);
      setWatchlist(r.watchlist);
    } catch {}
  }

  async function savePrediction() {
    if (!analysis) return;
    setSaving(true);
    try {
      await api.savePrediction({
        symbol: analysis.symbol,
        interval: analysis.interval,
        direction: analysis.prediction.direction,
        confidence: analysis.prediction.confidence,
        entry_zone: analysis.prediction.entry_zone,
        stop_loss: analysis.prediction.stop_loss,
        tp1: analysis.prediction.tp1,
        tp2: analysis.prediction.tp2,
        hold_time: analysis.prediction.hold_time,
        key_observation: analysis.prediction.key_observation,
        contributors_json: JSON.stringify(analysis.prediction.contributors),
        price: quote?.price ?? null,
      });
      pushToast("📒 Prediction logged to the track record");
      reloadHistory();
    } catch (e) {
      pushToast("Failed to log prediction: " + (e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const dataBadge = analysis
    ? analysis.simulated
      ? { text: "⚠ Synthetic data (add a key for live)", cls: "bg-amber-500/15 text-amber-300 border-amber-500/30" }
      : analysis.live_intraday
        ? { text: "● Live · " + analysis.data_source, cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" }
        : { text: "● Real daily · " + analysis.data_source, cls: "bg-sky-500/15 text-sky-300 border-sky-500/30" }
    : null;

  const changeCls = (quote?.percent_change ?? 0) >= 0 ? "text-bull" : "text-bear";

  return (
    <div className="min-h-screen">
      <DisclaimerBanner />

      {/* header */}
      <header className="flex items-center justify-between gap-4 border-b border-edge bg-[#0a0f1c] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-indigo-600 text-sm font-black text-white">
            ⌁
          </div>
          <div>
            <div className="text-sm font-bold text-slate-100">
              Mettlefx
              <span className="ml-2 hidden text-[10px] font-normal text-slate-500 sm:inline">
                transparent technical analysis
              </span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`hidden items-center gap-1.5 rounded-full border border-edge px-2.5 py-1 text-[10px] font-medium sm:flex ${
              analysis?.market_open ? "text-emerald-300" : "text-slate-500"
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${analysis?.market_open ? "bg-emerald-400 live-dot" : "bg-slate-600"}`} />
            {analysis?.market_open ? "Market open" : "Market closed (weekend)"}
          </span>
          <button
            onClick={() => setSettingsOpen(true)}
            className="rounded-lg border border-edge px-3 py-1.5 text-xs text-slate-300 transition-colors hover:border-sky-500/50 hover:text-sky-300"
          >
            ⚙ Data source {apiKeySet ? "· key set" : "· keyless"}
          </button>
        </div>
      </header>

      <TickerTape pairs={pairs} quotes={quotes} selected={symbol} onSelect={setSymbol} />

      {/* main grid */}
      <main className="mx-auto grid max-w-[1500px] grid-cols-12 gap-4 p-4">
        {/* left: watchlist */}
        <aside className="col-span-12 lg:col-span-2">
          <Watchlist
            pairs={pairs}
            watchlist={watchlist}
            selected={symbol}
            quotes={quotes}
            onSelect={setSymbol}
            onToggle={toggleWatchlist}
          />
        </aside>

        {/* center: chart */}
        <section className="col-span-12 space-y-4 lg:col-span-7">
          <div className="card overflow-hidden">
            {/* symbol header + timeframe */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-edge bg-slate-900/50 px-4 py-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold text-slate-100">{symbol}</h2>
                  {dataBadge && (
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${dataBadge.cls}`}>
                      {dataBadge.text}
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500">{pair?.name}</div>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right">
                  <div className={`font-mono text-xl font-bold ${changeCls}`}>
                    {quote ? fmtPrice(quote.price, pair?.prec ?? 5) : "—"}
                  </div>
                  <div className={`font-mono text-xs ${changeCls}`}>
                    {quote ? `${quote.percent_change >= 0 ? "+" : ""}${quote.percent_change.toFixed(3)}%` : ""}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  {TIMEFRAMES.map((tf) => (
                    <button
                      key={tf}
                      onClick={() => setInterval_(tf)}
                      className={`rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                        interval === tf
                          ? "bg-sky-600 text-white"
                          : "bg-slate-800/70 text-slate-400 hover:bg-slate-700 hover:text-slate-200"
                      }`}
                    >
                      {tf}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* overlay toggles */}
            <div className="flex flex-wrap items-center gap-2 border-b border-edge px-4 py-2 text-[11px]">
              <span className="mr-1 text-slate-500">Overlays:</span>
              {[
                { k: "EMA 20/50", v: showEMA, set: setShowEMA },
                { k: "SMA 50", v: showSMA, set: setShowSMA },
                { k: "Bollinger", v: showBB, set: setShowBB },
                { k: "Fibonacci", v: showFib, set: setShowFib },
                { k: "Entry/SL/TP", v: showLevels, set: setShowLevels },
              ].map((o) => (
                <button
                  key={o.k}
                  onClick={() => o.set(!o.v)}
                  className={`rounded-full border px-2.5 py-0.5 transition-colors ${
                    o.v
                      ? "border-sky-500/50 bg-sky-500/10 text-sky-300"
                      : "border-edge text-slate-500 hover:text-slate-300"
                  }`}
                >
                  {o.k}
                </button>
              ))}
              {error && <span className="ml-auto text-rose-400">⚠ {error}</span>}
            </div>

            <div className="h-[380px] p-1 sm:h-[440px]">
              <ChartPanel
                data={analysis}
                loading={!analysis}
                showEMA={showEMA}
                showSMA={showSMA}
                showBB={showBB}
                showFib={showFib}
                showLevels={showLevels}
              />
            </div>
          </div>

          <div className="card p-4">
            <SubPanels data={analysis} />
          </div>
        </section>

        {/* right: prediction + market details */}
        <aside className="col-span-12 space-y-4 lg:col-span-3">
          <PredictionCard
            data={analysis}
            pair={pair ?? ({ symbol, prec: 5, pip: 0.0001 } as Pair)}
            loading={!analysis}
            onSave={savePrediction}
            saving={saving}
          />
          <MarketDetails pair={pair ?? ({ symbol, base: "", quote: "", prec: 5, pip: 0.0001 } as Pair)} analysis={analysis} quote={quote} />
        </aside>
      </main>

      {/* bottom: history / track record / alerts */}
      <section className="mx-auto max-w-[1500px] px-4 pb-10">
        <div className="card overflow-hidden">
          <div className="flex gap-1 border-b border-edge px-3 pt-2">
            {(
              [
                ["history", `Prediction log (${predictions.length})`],
                ["record", "Track record"],
                ["alerts", `Alerts (${alerts.length})`],
                ["backtest", "Backtest"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`rounded-t-lg border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
                  tab === key
                    ? "border-sky-500 text-sky-300"
                    : "border-transparent text-slate-500 hover:text-slate-300"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="p-4">
            {tab === "history" && (
              <HistoryPanel
                predictions={predictions}
                pairs={pairs}
                onResolved={reloadHistory}
                refreshKey={refreshKey}
              />
            )}
            {tab === "record" && <TrackRecord stats={stats ?? ({ total_resolved: 0, hits: 0, misses: 0, breakeven: 0, win_rate: null, by_direction: {} } as Stats)} />}
            {tab === "alerts" && (
              <AlertsPanel alerts={alerts} pairs={pairs} selected={symbol} onChanged={() => api.alerts().then((r) => setAlerts(r.alerts))} />
            )}
            {tab === "backtest" && (
              <BacktestPanel
                pairs={pairs.map((p) => ({ symbol: p.symbol, prec: p.prec }))}
                defaultSymbol={symbol}
              />
            )}
          </div>
        </div>

        <footer className="mt-6 space-y-2 text-center text-[11px] leading-relaxed text-slate-600">
          <p>
            Data: Twelve Data (demo tier), ECB reference rates via Frankfurter, Forex Factory economic
            calendar. Simulated data is clearly labelled. Signals are a weighted composite of classic
            technical indicators — probabilistic, not predictive.
          </p>
          <p className="font-medium text-slate-500">
            Educational tool only. This is not financial advice, and no signal is a guarantee. Trading
            foreign exchange on margin carries a high level of risk.
          </p>
        </footer>
      </section>

      {/* toasts */}
      <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-80 flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto rounded-lg border border-edge bg-slate-900/95 px-3 py-2.5 text-xs text-slate-200 shadow-xl"
          >
            {t.text}
          </div>
        ))}
      </div>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        apiKeySet={apiKeySet}
        apiKey={apiKey}
        onSaved={() => {
          setApiKeySet(true);
          api.settings().then((s) => {
            setApiKeySet(s.api_key_set);
            setApiKey(s.api_key || "");
          });
          loadAnalysis();
        }}
      />
    </div>
  );
}
