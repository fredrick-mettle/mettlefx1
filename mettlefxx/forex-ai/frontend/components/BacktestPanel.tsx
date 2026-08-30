"use client";

import { useEffect, useRef, useState } from "react";
import { createChart, ColorType, type IChartApi, type ISeriesApi } from "lightweight-charts";
import type { BacktestResult } from "@/lib/types";
import { api, fmtNum, fmtPrice } from "@/lib/api";

interface Props {
  pairs: { symbol: string; prec: number }[];
  defaultSymbol: string;
}

function EquityCurve({ result }: { result: BacktestResult | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Line"> | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    const chart = createChart(ref.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#64748b", fontSize: 10 },
      grid: { vertLines: { color: "rgba(148,163,184,0.05)" }, horzLines: { color: "rgba(148,163,184,0.05)" } },
      rightPriceScale: { borderColor: "rgba(148,163,184,0.1)" },
      timeScale: { borderColor: "rgba(148,163,184,0.1)", timeVisible: true, secondsVisible: false },
      crosshair: {
        vertLine: { color: "rgba(148,163,184,0.2)", labelBackgroundColor: "#334155" },
        horzLine: { color: "rgba(148,163,184,0.2)", labelBackgroundColor: "#334155" },
      },
    });
    const line = chart.addLineSeries({ color: "#38bdf8", lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
    chartRef.current = chart;
    seriesRef.current = line;
    return () => { chart.remove(); chartRef.current = null; seriesRef.current = null; };
  }, []);

  useEffect(() => {
    if (!chartRef.current || !seriesRef.current || !result) return;
    const data = result.equity_curve.map((e) => ({
      time: Math.floor(new Date(e.time).getTime() / 1000) as any,
      value: e.pips,
    }));
    seriesRef.current.setData(data);
    chartRef.current.timeScale().fitContent();
  }, [result]);

  return <div ref={ref} className="h-40 w-full" />;
}

export default function BacktestPanel({ pairs, defaultSymbol }: Props) {
  const [symbol, setSymbol] = useState(defaultSymbol);
  const [interval, setInterval_] = useState("H1");
  const [spread, setSpread] = useState<string>("");
  const [maxHold, setMaxHold] = useState<string>("");
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showTrades, setShowTrades] = useState(false);

  const prec = pairs.find((p) => p.symbol === symbol)?.prec ?? 5;

  async function run() {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const r = await api.backtest(
        symbol,
        interval,
        spread.trim() ? Number(spread) : undefined,
        maxHold.trim() ? Number(maxHold) : undefined,
      );
      setResult(r);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const m = result?.metrics;

  return (
    <div className="space-y-4">
      {/* controls */}
      <div className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-slate-500">Pair</span>
          <select
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            className="rounded-lg border border-edge bg-slate-900/70 px-2.5 py-2 text-sm text-slate-200 outline-none focus:border-sky-500/60"
          >
            {pairs.map((p) => (
              <option key={p.symbol} value={p.symbol}>{p.symbol}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-slate-500">Timeframe</span>
          <select
            value={interval}
            onChange={(e) => setInterval_(e.target.value)}
            className="rounded-lg border border-edge bg-slate-900/70 px-2.5 py-2 text-sm text-slate-200 outline-none focus:border-sky-500/60"
          >
            {["M1", "M5", "M15", "H1", "H4", "D1"].map((tf) => (
              <option key={tf} value={tf}>{tf}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-slate-500">
            Spread (pips, blank = typical)
          </span>
          <input
            type="number"
            step="0.1"
            min="0"
            value={spread}
            onChange={(e) => setSpread(e.target.value)}
            placeholder="auto"
            className="w-28 rounded-lg border border-edge bg-slate-900/70 px-2.5 py-2 font-mono text-sm text-slate-200 outline-none focus:border-sky-500/60"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-slate-500">
            Max hold (bars)
          </span>
          <input
            type="number"
            min="1"
            max="500"
            value={maxHold}
            onChange={(e) => setMaxHold(e.target.value)}
            placeholder="auto"
            className="w-28 rounded-lg border border-edge bg-slate-900/70 px-2.5 py-2 font-mono text-sm text-slate-200 outline-none focus:border-sky-500/60"
          />
        </label>
        <button
          onClick={run}
          disabled={loading}
          className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-50"
        >
          {loading ? "Running…" : "Run backtest"}
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {loading && !result && (
        <div className="rounded-lg border border-edge bg-slate-900/40 p-6 text-center text-sm text-slate-500">
          Fetching real historical data and simulating ~thousands of trades… this can take a few seconds.
        </div>
      )}

      {result && m && (
        <>
          {/* verdict banner */}
          <div
            className={`rounded-lg border p-4 ${
              (m.expectancy_r ?? 0) > 0.05
                ? "border-emerald-500/30 bg-emerald-500/10"
                : (m.expectancy_r ?? 0) < -0.05
                  ? "border-rose-500/30 bg-rose-500/10"
                  : "border-amber-500/30 bg-amber-500/10"
            }`}
          >
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Verdict · {result.symbol} {result.interval} · {result.data_source}
              {result.close_only ? " (close-only)" : ""}
            </div>
            <p className="text-sm leading-relaxed text-slate-200">{result.verdict}</p>
            <p className="mt-1 text-[10px] text-slate-500">
              {result.period.start.slice(0, 10)} → {result.period.end.slice(0, 10)} · {result.bars} bars ·{" "}
              {result.params.entry} · {result.params.stop} / {result.params.target} · {result.params.costs}
            </p>
          </div>

          {/* metrics grid */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["Trades", m.trades],
              ["Win rate", m.win_rate != null ? `${m.win_rate}%` : "—"],
              ["Profit factor", m.profit_factor != null ? m.profit_factor : "—"],
              ["Expectancy (R)", m.expectancy_r != null ? fmtNum(m.expectancy_r, 3) : "—"],
              ["Avg pips/trade", m.avg_pips != null ? m.avg_pips : "—"],
              ["Max drawdown (R)", fmtNum(m.max_drawdown_r, 1)],
              ["Total R", fmtNum(m.total_r, 1)],
              ["Buy & hold", m.buy_hold_pct != null ? `${m.buy_hold_pct}%` : "—"],
            ].map(([label, val]) => (
              <div key={label as string} className="rounded-lg bg-slate-900/60 p-3">
                <div className="text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
                <div className="font-mono text-lg font-semibold text-slate-100">{val}</div>
              </div>
            ))}
          </div>

          {/* equity curve */}
          <div className="rounded-lg border border-edge bg-slate-900/40 p-3">
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Cumulative P&L (pips, after spread)
            </div>
            <EquityCurve result={result} />
          </div>

          {/* by direction */}
          {Object.keys(result.by_direction).length > 0 && (
            <div className="rounded-lg border border-edge bg-slate-900/40 p-3">
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                By direction
              </div>
              <div className="grid grid-cols-2 gap-2">
                {Object.entries(result.by_direction).map(([dir, d]) => (
                  <div key={dir} className="rounded-lg bg-slate-900/60 p-3">
                    <div
                      className={`text-sm font-semibold ${
                        dir === "Bullish" ? "text-bull" : "text-bear"
                      }`}
                    >
                      {dir}
                    </div>
                    <div className="mt-1 text-xs text-slate-400">
                      {d.trades} trades · win rate {d.win_rate != null ? `${d.win_rate}%` : "—"}
                    </div>
                    <div className="text-xs text-slate-500">
                      expectancy {fmtNum(d.expectancy_r, 3)}R · {fmtNum(d.avg_pips, 2)} pips/trade
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* assumptions */}
          <details className="rounded-lg border border-edge bg-slate-900/40 p-3">
            <summary className="cursor-pointer text-xs font-medium text-slate-300">
              Methodology & assumptions (why these numbers are honest)
            </summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed text-slate-400">
              {result.assumptions.map((a, i) => (
                <li key={i}>{a}</li>
              ))}
            </ul>
          </details>

          {/* trades */}
          <div>
            <button
              onClick={() => setShowTrades((s) => !s)}
              className="rounded-lg border border-edge px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-sky-500/50 hover:text-sky-300"
            >
              {showTrades ? "Hide" : "Show"} trade log ({result.trades.length})
            </button>
            {showTrades && (
              <div className="scroll-thin mt-3 max-h-72 overflow-auto rounded-lg border border-edge">
                <table className="w-full text-left text-[11px]">
                  <thead className="sticky top-0 bg-panel text-[10px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-2 py-2">Opened</th>
                      <th className="px-2 py-2">Dir</th>
                      <th className="px-2 py-2">Entry</th>
                      <th className="px-2 py-2">SL</th>
                      <th className="px-2 py-2">TP</th>
                      <th className="px-2 py-2">Exit</th>
                      <th className="px-2 py-2">Outcome</th>
                      <th className="px-2 py-2">R</th>
                      <th className="px-2 py-2">Pips</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.trades.map((t, i) => (
                      <tr key={i} className="border-t border-edge/60 hover:bg-slate-800/30">
                        <td className="px-2 py-1.5 text-slate-500">{t.entry_time.slice(0, 10)}</td>
                        <td className={`px-2 py-1.5 font-semibold ${t.direction === "Bullish" ? "text-bull" : "text-bear"}`}>
                          {t.direction === "Bullish" ? "L" : "S"}
                        </td>
                        <td className="px-2 py-1.5 font-mono text-slate-300">{fmtPrice(t.entry, prec)}</td>
                        <td className="px-2 py-1.5 font-mono text-slate-500">{fmtPrice(t.sl, prec)}</td>
                        <td className="px-2 py-1.5 font-mono text-slate-500">{fmtPrice(t.tp1, prec)}</td>
                        <td className="px-2 py-1.5 font-mono text-slate-300">{fmtPrice(t.exit, prec)}</td>
                        <td className={`px-2 py-1.5 font-medium ${t.outcome === "win" ? "text-bull" : t.outcome === "loss" ? "text-bear" : "text-slate-500"}`}>
                          {t.outcome}
                        </td>
                        <td className={`px-2 py-1.5 font-mono ${t.r >= 0 ? "text-slate-300" : "text-rose-400"}`}>
                          {t.r >= 0 ? "+" : ""}{fmtNum(t.r, 2)}
                        </td>
                        <td className={`px-2 py-1.5 font-mono ${t.pips >= 0 ? "text-slate-300" : "text-rose-400"}`}>
                          {t.pips >= 0 ? "+" : ""}{fmtNum(t.pips, 1)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {!result && !loading && !error && (
        <div className="rounded-lg border border-edge bg-slate-900/40 p-6 text-sm text-slate-500">
          Pick a pair and timeframe, then run. The backtester replays the exact signal engine over{" "}
          <span className="text-slate-300">real historical data</span> — up to ~7 months of H1 bars or{" "}
          <span className="text-slate-300">27 years of daily data</span> — deducting spread on every trade.
          Intraday timeframes need live data: EUR/USD &amp; USD/JPY work keyless; add a Twelve Data key for
          the rest.
        </div>
      )}
    </div>
  );
}
