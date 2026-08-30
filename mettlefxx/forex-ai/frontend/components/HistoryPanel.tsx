"use client";

import { useState } from "react";
import type { Pair, PredictionRecord } from "@/lib/types";
import { api, fmtPrice, timeAgo } from "@/lib/api";

interface Props {
  predictions: PredictionRecord[];
  pairs: Pair[];
  onResolved: () => void;
  refreshKey: number;
}

const OUTCOME_LABEL: Record<string, { label: string; cls: string }> = {
  hit: { label: "✓ Hit", cls: "text-bull" },
  miss: { label: "✗ Miss", cls: "text-bear" },
  breakeven: { label: "≈ Breakeven", cls: "text-slate-400" },
};

export default function HistoryPanel({ predictions, pairs, onResolved, refreshKey }: Props) {
  const [busy, setBusy] = useState<string | null>(null);

  const prec = (sym: string) => pairs.find((p) => p.symbol === sym)?.prec ?? 5;

  async function resolve(id: string, outcome: string) {
    setBusy(id);
    try {
      await api.resolvePrediction(id, outcome);
      onResolved();
    } finally {
      setBusy(null);
    }
  }

  if (predictions.length === 0) {
    return (
      <div className="card p-6 text-center text-sm text-slate-500">
        No predictions logged yet. Click{" "}
        <span className="text-slate-300">“Log this prediction to the track record”</span> on the signal
        card, then mark the outcome here once the trade plays out — this is how the win rate stays honest.
      </div>
    );
  }

  return (
    <div className="scroll-thin max-h-[480px] overflow-y-auto pr-1">
      <table className="w-full text-left text-xs">
        <thead className="sticky top-0 bg-panel text-[10px] uppercase tracking-wider text-slate-500">
          <tr>
            <th className="px-2 py-2">When</th>
            <th className="px-2 py-2">Pair</th>
            <th className="px-2 py-2">TF</th>
            <th className="px-2 py-2">Signal</th>
            <th className="px-2 py-2">Conf</th>
            <th className="px-2 py-2">Entry → SL / TP</th>
            <th className="px-2 py-2">Outcome</th>
          </tr>
        </thead>
        <tbody>
          {predictions.map((p) => {
            const dirCls =
              p.direction === "Bullish"
                ? "text-bull"
                : p.direction === "Bearish"
                  ? "text-bear"
                  : "text-slate-300";
            const o = p.outcome ? OUTCOME_LABEL[p.outcome] : null;
            return (
              <tr key={p.id} className="border-t border-edge/60 hover:bg-slate-800/30">
                <td className="px-2 py-2 text-slate-500" title={p.created_at}>
                  {timeAgo(p.created_at)}
                </td>
                <td className="px-2 py-2 font-medium text-slate-200">{p.symbol}</td>
                <td className="px-2 py-2 text-slate-500">{p.interval}</td>
                <td className={`px-2 py-2 font-semibold ${dirCls}`}>{p.direction}</td>
                <td className="px-2 py-2 font-mono text-slate-300">{Math.round(p.confidence)}%</td>
                <td className="px-2 py-2 font-mono text-[11px] text-slate-400">
                  {fmtPrice(p.entry_low, prec(p.symbol))} → {fmtPrice(p.stop_loss, prec(p.symbol))} /{" "}
                  {fmtPrice(p.tp1, prec(p.symbol))}
                </td>
                <td className="px-2 py-2">
                  {p.resolved && o ? (
                    <span className={`font-semibold ${o.cls}`}>{o.label}</span>
                  ) : (
                    <div className="flex gap-1">
                      {(["hit", "miss", "breakeven"] as const).map((oc) => (
                        <button
                          key={oc}
                          disabled={busy === p.id}
                          onClick={() => resolve(p.id, oc)}
                          className="rounded border border-edge px-1.5 py-0.5 text-[10px] text-slate-400 transition-colors hover:border-sky-500/50 hover:text-sky-300 disabled:opacity-40"
                          title={`Mark as ${oc}`}
                        >
                          {oc === "hit" ? "✓" : oc === "miss" ? "✗" : "≈"}
                        </button>
                      ))}
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
