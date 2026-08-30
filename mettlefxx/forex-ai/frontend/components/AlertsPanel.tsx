"use client";

import { useState } from "react";
import type { AlertItem, Pair } from "@/lib/types";
import { api, timeAgo } from "@/lib/api";

interface Props {
  alerts: AlertItem[];
  pairs: Pair[];
  selected: string;
  onChanged: () => void;
}

export default function AlertsPanel({ alerts, pairs, selected, onChanged }: Props) {
  const [direction, setDirection] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    try {
      await api.createAlert(selected, direction);
      setDirection(null);
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    await api.deleteAlert(id);
    onChanged();
  }

  return (
    <div className="card p-4">
      <h3 className="mb-3 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
        Signal alerts
      </h3>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <select
          value={direction ?? ""}
          onChange={(e) => setDirection(e.target.value || null)}
          className="rounded-lg border border-edge bg-slate-900/70 px-2 py-1.5 text-xs text-slate-200 outline-none focus:border-sky-500/60"
        >
          <option value="">Any direction</option>
          <option value="Bullish">Bullish only</option>
          <option value="Bearish">Bearish only</option>
        </select>
        <button
          onClick={create}
          disabled={busy}
          className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-50"
        >
          {busy ? "Adding…" : `Alert me on ${selected}`}
        </button>
      </div>

      {alerts.length === 0 ? (
        <p className="text-xs text-slate-600">
          No alerts yet. Alerts re-check the latest signal on page load and surface a toast when your
          condition matches.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {alerts.map((a) => (
            <li
              key={a.id}
              className="flex items-center justify-between rounded-lg bg-slate-900/50 px-2.5 py-1.5 text-xs"
            >
              <div>
                <span className="font-medium text-slate-200">{a.symbol}</span>
                <span className="ml-2 text-slate-500">
                  {a.direction ?? "any direction"}
                </span>
                <span className="ml-2 text-[10px] text-slate-600">{timeAgo(a.created_at)}</span>
              </div>
              <button
                onClick={() => remove(a.id)}
                className="text-slate-500 hover:text-rose-400"
                title="Delete alert"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
