"use client";

import type { Pair, Quote } from "@/lib/types";
import { fmtPrice } from "@/lib/api";

interface Props {
  pairs: Pair[];
  quotes: Record<string, Quote>;
  onSelect: (symbol: string) => void;
  selected: string;
}

export default function TickerTape({ pairs, quotes, onSelect, selected }: Props) {
  const cells = pairs.map((p) => {
    const q = quotes[p.symbol];
    const chg = q?.percent_change ?? 0;
    const up = chg >= 0;
    return (
      <button
        key={p.symbol}
        onClick={() => onSelect(p.symbol)}
        className={`flex shrink-0 items-center gap-2 border-r border-edge px-4 py-1.5 text-xs transition-colors hover:bg-slate-800/40 ${
          selected === p.symbol ? "bg-slate-800/60" : ""
        }`}
      >
        <span className="font-semibold text-slate-200">{p.symbol}</span>
        <span className="font-mono text-slate-300">
          {q ? fmtPrice(q.price, p.prec) : "—"}
        </span>
        <span
          className={`font-mono ${up ? "text-bull" : "text-bear"}`}
        >
          {q ? `${up ? "+" : ""}${chg.toFixed(2)}%` : ""}
        </span>
        {q?.simulated && (
          <span className="rounded bg-amber-500/15 px-1 text-[9px] font-medium text-amber-400">
            synth
          </span>
        )}
      </button>
    );
  });

  return (
    <div className="relative overflow-hidden border-b border-edge bg-[#0a0f1c]">
      <div className="ticker-track flex w-max">
        {cells}
        {pairs.map((p) => {
          const q = quotes[p.symbol];
          const chg = q?.percent_change ?? 0;
          const up = chg >= 0;
          return (
            <button
              key={`dup-${p.symbol}`}
              onClick={() => onSelect(p.symbol)}
              className={`flex shrink-0 items-center gap-2 border-r border-edge px-4 py-1.5 text-xs transition-colors hover:bg-slate-800/40 ${
                selected === p.symbol ? "bg-slate-800/60" : ""
              }`}
            >
              <span className="font-semibold text-slate-200">{p.symbol}</span>
              <span className="font-mono text-slate-300">
                {q ? fmtPrice(q.price, p.prec) : "—"}
              </span>
              <span className={`font-mono ${up ? "text-bull" : "text-bear"}`}>
                {q ? `${up ? "+" : ""}${chg.toFixed(2)}%` : ""}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
