"use client";

import type { AnalysisResponse, Pair } from "@/lib/types";
import { fmtNum, fmtPrice } from "@/lib/api";

interface Props {
  data: AnalysisResponse | null;
  pair: Pair;
  loading: boolean;
  onSave: () => void;
  saving: boolean;
}

const DIR_STYLE: Record<string, { label: string; cls: string; badge: string }> = {
  Bullish: { label: "Bullish", cls: "text-bull", badge: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30" },
  Bearish: { label: "Bearish", cls: "text-bear", badge: "bg-rose-500/15 text-rose-400 border-rose-500/30" },
  Neutral: { label: "Neutral", cls: "text-slate-300", badge: "bg-slate-500/15 text-slate-300 border-slate-500/30" },
};

export default function PredictionCard({ data, pair, loading, onSave, saving }: Props) {
  if (loading || !data) {
    return (
      <div className="card p-4">
        <div className="flex h-64 items-center justify-center text-sm text-slate-500">
          <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-sky-500 border-t-transparent" />
        </div>
      </div>
    );
  }

  const p = data.prediction;
  const s = DIR_STYLE[p.direction];
  const prec = pair.prec;

  const confWidth = p.confidence;
  const confColor =
    p.direction === "Bullish" ? "#22c55e" : p.direction === "Bearish" ? "#f43f5e" : "#64748b";

  return (
    <div className="card overflow-hidden">
      <div className="border-b border-edge bg-slate-900/50 px-4 py-3">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Composite signal
            </div>
            <div className="text-xs text-slate-500">{pair.symbol} · {data.interval}</div>
          </div>
          <span className={`rounded-full border px-2.5 py-1 text-xs font-bold ${s.badge}`}>
            {s.label}
          </span>
        </div>
      </div>

      <div className="space-y-4 p-4">
        {/* Confidence */}
        <div>
          <div className="mb-1 flex items-baseline justify-between">
            <span className="text-xs text-slate-400">Confidence (never certainty)</span>
            <span className="font-mono text-xl font-bold" style={{ color: confColor }}>
              {p.confidence}%
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full transition-all duration-700"
              style={{ width: `${confWidth}%`, backgroundColor: confColor }}
            />
          </div>
          <div className="mt-1 text-[10px] text-slate-500">
            composite score {p.score >= 0 ? "+" : ""}{p.score.toFixed(2)} · range −1 … +1
          </div>
        </div>

        {/* Levels */}
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-lg bg-slate-900/60 p-2.5">
            <div className="text-[10px] uppercase tracking-wide text-slate-500">Entry zone</div>
            <div className="font-mono text-slate-100">
              {fmtPrice(p.entry_zone.low, prec)}
              <span className="mx-1 text-slate-600">–</span>
              {fmtPrice(p.entry_zone.high, prec)}
            </div>
          </div>
          <div className="rounded-lg bg-slate-900/60 p-2.5">
            <div className="text-[10px] uppercase tracking-wide text-slate-500">Stop loss</div>
            <div className="font-mono text-bear">{fmtPrice(p.stop_loss, prec)}</div>
          </div>
          <div className="rounded-lg bg-slate-900/60 p-2.5">
            <div className="text-[10px] uppercase tracking-wide text-slate-500">TP1</div>
            <div className="font-mono text-bull">
              {fmtPrice(p.tp1, prec)}
              <span className="ml-1 text-[10px] text-slate-500">R:R {p.rr_tp1.toFixed(1)}</span>
            </div>
          </div>
          <div className="rounded-lg bg-slate-900/60 p-2.5">
            <div className="text-[10px] uppercase tracking-wide text-slate-500">TP2</div>
            <div className="font-mono text-bull">
              {fmtPrice(p.tp2, prec)}
              <span className="ml-1 text-[10px] text-slate-500">R:R {p.rr_tp2.toFixed(1)}</span>
            </div>
          </div>
        </div>

        {/* Hold time */}
        <div className="flex items-center justify-between text-sm">
          <span className="text-xs text-slate-400">Suggested hold</span>
          <span className="rounded bg-sky-500/10 px-2 py-0.5 font-medium text-sky-300">
            {p.hold_time}
          </span>
        </div>
        <div className="-mt-2 text-[10px] text-slate-500">{p.hold_note}</div>

        {/* Key observation */}
        <div className="rounded-lg border border-edge bg-slate-900/40 p-3">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Key observation
          </div>
          <p className="text-xs leading-relaxed text-slate-300">{p.key_observation}</p>
        </div>

        {/* Contributing signals — transparency */}
        <div>
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            What contributed to this signal
          </div>
          <div className="space-y-1.5">
            {p.contributors.map((c) => {
              const col =
                c.signal === "Bullish" ? "text-bull" : c.signal === "Bearish" ? "text-bear" : "text-slate-400";
              return (
                <div key={c.id} className="flex items-start gap-2">
                  <span
                    className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${
                      c.signal === "Bullish" ? "bg-bull" : c.signal === "Bearish" ? "bg-bear" : "bg-slate-500"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-xs text-slate-300">{c.name}</span>
                      <span className={`shrink-0 text-[10px] font-semibold ${col}`}>
                        {c.signal} {c.score >= 0 ? "+" : ""}{c.score.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <div className="h-1 flex-1 overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full"
                          style={{
                            width: `${(Math.abs(c.score) / 1) * 100}%`,
                            backgroundColor:
                              c.signal === "Bullish" ? "#22c55e" : c.signal === "Bearish" ? "#f43f5e" : "#64748b",
                          }}
                        />
                      </div>
                      <span className="shrink-0 text-[9px] text-slate-600">w{c.weight.toFixed(2)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <button
          onClick={onSave}
          disabled={saving}
          className="w-full rounded-lg border border-sky-500/40 bg-sky-600/10 py-2 text-sm font-medium text-sky-300 transition-colors hover:bg-sky-600/20 disabled:opacity-50"
        >
          {saving ? "Logging…" : "Log this prediction to the track record"}
        </button>
      </div>
    </div>
  );
}
