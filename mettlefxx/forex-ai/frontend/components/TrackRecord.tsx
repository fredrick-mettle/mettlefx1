"use client";

import type { Stats } from "@/lib/types";

interface Props {
  stats: Stats;
}

export default function TrackRecord({ stats }: Props) {
  const win = stats.win_rate;
  const total = stats.total_resolved;

  return (
    <div className="card p-4">
      <h3 className="mb-3 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
        Track record — evaluated honestly
      </h3>

      {total === 0 ? (
        <p className="text-xs text-slate-500">
          No resolved predictions yet. The win rate below only counts signals whose outcome has been
          marked after the fact — never cherry-picked.
        </p>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-slate-900/60 p-2.5">
              <div className="font-mono text-2xl font-bold text-sky-300">
                {win != null ? `${win}%` : "—"}
              </div>
              <div className="text-[10px] text-slate-500">win rate</div>
            </div>
            <div className="rounded-lg bg-slate-900/60 p-2.5">
              <div className="font-mono text-2xl font-bold text-bull">{stats.hits}</div>
              <div className="text-[10px] text-slate-500">hits</div>
            </div>
            <div className="rounded-lg bg-slate-900/60 p-2.5">
              <div className="font-mono text-2xl font-bold text-bear">{stats.misses}</div>
              <div className="text-[10px] text-slate-500">misses</div>
            </div>
          </div>

          <div className="flex items-center gap-2 text-[10px] text-slate-500">
            <span>{stats.total_resolved} resolved</span>
            <span>·</span>
            <span>{stats.breakeven} breakeven</span>
            {stats.hits + stats.misses > 0 && (
              <>
                <span>·</span>
                <span>
                  sample is tiny — treat the number as indicative, not proof
                </span>
              </>
            )}
          </div>

          {Object.keys(stats.by_direction).length > 0 && (
            <div className="space-y-1">
              {Object.entries(stats.by_direction).map(([dir, d]) => (
                <div key={dir} className="flex items-center justify-between text-xs">
                  <span
                    className={
                      dir === "Bullish"
                        ? "text-bull"
                        : dir === "Bearish"
                          ? "text-bear"
                          : "text-slate-400"
                    }
                  >
                    {dir}
                  </span>
                  <span className="text-slate-500">
                    {d.hit}/{d.total} hit
                    {d.total > 0 ? ` (${Math.round((d.hit / d.total) * 100)}%)` : ""}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
