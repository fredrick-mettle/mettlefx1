"use client";

import type { Pair, Quote } from "@/lib/types";
import { fmtPrice } from "@/lib/api";

interface Props {
  pairs: Pair[];
  watchlist: string[];
  selected: string;
  quotes: Record<string, Quote>;
  onSelect: (symbol: string) => void;
  onToggle: (symbol: string) => void;
}

function PairRow({
  pair,
  quote,
  active,
  starred,
  onSelect,
  onToggle,
}: {
  pair: Pair;
  quote?: Quote;
  active: boolean;
  starred: boolean;
  onSelect: () => void;
  onToggle: () => void;
}) {
  const chg = quote?.percent_change ?? 0;
  const up = chg >= 0;
  return (
    <div
      className={`group flex cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-sm transition-colors ${
        active ? "bg-sky-500/10 ring-1 ring-sky-500/30" : "hover:bg-slate-800/50"
      }`}
      onClick={onSelect}
    >
      <div className="flex items-center gap-1.5">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onToggle();
          }}
          className={`text-sm leading-none ${starred ? "text-amber-400" : "text-slate-600 hover:text-slate-400"}`}
          title={starred ? "Remove from watchlist" : "Add to watchlist"}
        >
          ★
        </button>
        <div>
          <div className="font-medium text-slate-200">{pair.symbol}</div>
          <div className="text-[10px] text-slate-500">{pair.group}</div>
        </div>
      </div>
      <div className="text-right">
        <div className="font-mono text-xs text-slate-300">
          {quote ? fmtPrice(quote.price, pair.prec) : "—"}
        </div>
        <div className={`font-mono text-[10px] ${up ? "text-bull" : "text-bear"}`}>
          {quote ? `${up ? "▲" : "▼"} ${Math.abs(chg).toFixed(2)}%` : ""}
        </div>
      </div>
    </div>
  );
}

export default function Watchlist({ pairs, watchlist, selected, quotes, onSelect, onToggle }: Props) {
  const starred = pairs.filter((p) => watchlist.includes(p.symbol));
  const rest = pairs.filter((p) => !watchlist.includes(p.symbol));

  return (
    <div className="scroll-thin flex max-h-[78vh] flex-col gap-4 overflow-y-auto">
      {starred.length > 0 && (
        <div>
          <h3 className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Watchlist
          </h3>
          {starred.map((p) => (
            <PairRow
              key={p.symbol}
              pair={p}
              quote={quotes[p.symbol]}
              active={selected === p.symbol}
              starred
              onSelect={() => onSelect(p.symbol)}
              onToggle={() => onToggle(p.symbol)}
            />
          ))}
        </div>
      )}
      <div>
        <h3 className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          All pairs
        </h3>
        {rest.map((p) => (
          <PairRow
            key={p.symbol}
            pair={p}
            quote={quotes[p.symbol]}
            active={selected === p.symbol}
            starred={false}
            onSelect={() => onSelect(p.symbol)}
            onToggle={() => onToggle(p.symbol)}
          />
        ))}
      </div>
    </div>
  );
}
