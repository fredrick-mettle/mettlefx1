"use client";

import { useEffect, useState } from "react";
import type { AnalysisResponse, CalEvent, Pair, Quote } from "@/lib/types";
import { api, fmtPrice } from "@/lib/api";

interface Props {
  pair: Pair;
  analysis: AnalysisResponse | null;
  quote: Quote | null;
}

function impactColor(impact: string): string {
  switch (impact) {
    case "High":
      return "text-rose-400";
    case "Medium":
      return "text-amber-400";
    default:
      return "text-slate-400";
  }
}

export default function MarketDetails({ pair, analysis, quote }: Props) {
  const [events, setEvents] = useState<CalEvent[]>([]);
  const [calLoading, setCalLoading] = useState(false);

  useEffect(() => {
    let live = true;
    setCalLoading(true);
    api
      .calendar(pair.symbol)
      .then((r) => live && setEvents(r.events))
      .catch(() => live && setEvents([]))
      .finally(() => live && setCalLoading(false));
    const t = setInterval(() => {
      api.calendar(pair.symbol).then((r) => live && setEvents(r.events)).catch(() => {});
    }, 120000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [pair.symbol]);

  const prec = pair.prec ?? 5;
  const spread = pair.spread_pips ?? 1.0;

  return (
    <div className="card p-4">
      <h3 className="mb-3 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
        Market details — {pair.symbol}
      </h3>

      {/* quote stats */}
      <div className="grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-lg bg-slate-900/60 p-2.5">
          <div className="text-[10px] uppercase tracking-wide text-slate-500">Bid / last</div>
          <div className="font-mono text-slate-100">
            {quote ? fmtPrice(quote.price, prec) : "—"}
          </div>
        </div>
        <div className="rounded-lg bg-slate-900/60 p-2.5">
          <div className="text-[10px] uppercase tracking-wide text-slate-500">Typical spread</div>
          <div className="font-mono text-slate-300">{spread.toFixed(1)} pips</div>
        </div>
        <div className="rounded-lg bg-slate-900/60 p-2.5">
          <div className="text-[10px] uppercase tracking-wide text-slate-500">Day high</div>
          <div className="font-mono text-slate-300">{quote ? fmtPrice(quote.high, prec) : "—"}</div>
        </div>
        <div className="rounded-lg bg-slate-900/60 p-2.5">
          <div className="text-[10px] uppercase tracking-wide text-slate-500">Day low</div>
          <div className="font-mono text-slate-300">{quote ? fmtPrice(quote.low, prec) : "—"}</div>
        </div>
        <div className="col-span-2 rounded-lg bg-slate-900/60 p-2.5">
          <div className="text-[10px] uppercase tracking-wide text-slate-500">24h change</div>
          <div
            className={`font-mono ${
              (quote?.percent_change ?? 0) >= 0 ? "text-bull" : "text-bear"
            }`}
          >
            {quote ? `${quote.percent_change >= 0 ? "+" : ""}${quote.percent_change.toFixed(3)}%` : "—"}
            {quote?.simulated && (
              <span className="ml-2 rounded bg-amber-500/15 px-1 text-[9px] font-medium text-amber-400">
                synthetic
              </span>
            )}
          </div>
        </div>
        <div className="col-span-2 rounded-lg bg-slate-900/60 p-2.5 text-xs text-slate-400">
          <span className="text-slate-500">ATR(14):</span>{" "}
          <span className="font-mono text-slate-200">
            {analysis ? fmtPrice(analysis.atr, prec) : "—"}
          </span>
          <span className="text-slate-600"> · </span>
          <span className="font-mono text-slate-400">
            {analysis ? `${analysis.atr_pct.toFixed(3)}%` : "—"}
          </span>
          <span className="ml-1 text-slate-500">volatility</span>
        </div>
      </div>

      {/* sessions */}
      <div className="mt-4">
        <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          Trading sessions (UTC)
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(analysis?.sessions ?? []).map((s) => (
            <span
              key={s.name}
              className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                s.active
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : "border-edge text-slate-500"
              }`}
              title={`${s.open}:00–${s.close}:00 UTC · ${s.tz}`}
            >
              <span className={`mr-1 inline-block h-1.5 w-1.5 rounded-full ${s.active ? "bg-emerald-400 live-dot" : "bg-slate-600"}`} />
              {s.name}
            </span>
          ))}
        </div>
      </div>

      {/* economic calendar */}
      <div className="mt-4">
        <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          Economic calendar ({pair.base}/{pair.quote})
        </div>
        {calLoading && events.length === 0 ? (
          <p className="text-xs text-slate-500">Loading calendar…</p>
        ) : events.length === 0 ? (
          <p className="text-xs text-slate-600">No upcoming high-impact events found.</p>
        ) : (
          <ul className="scroll-thin max-h-44 space-y-1.5 overflow-y-auto pr-1">
            {events.map((e, i) => (
              <li key={i} className="rounded-lg bg-slate-900/50 px-2.5 py-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs text-slate-300">{e.title}</span>
                  <span className={`shrink-0 text-[10px] font-semibold ${impactColor(e.impact)}`}>
                    {e.impact}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center gap-2 text-[10px] text-slate-500">
                  <span>{e.country}</span>
                  <span>·</span>
                  <span>
                    {new Date(e.date).toLocaleString([], {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                  {e.forecast && <span>· f:{e.forecast}</span>}
                  {e.previous && <span>· p:{e.previous}</span>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
