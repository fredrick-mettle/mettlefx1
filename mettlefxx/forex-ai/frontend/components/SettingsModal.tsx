"use client";

import { useState } from "react";
import { api } from "@/lib/api";

interface Props {
  open: boolean;
  onClose: () => void;
  apiKeySet: boolean;
  apiKey: string;
  onSaved: () => void;
}

export default function SettingsModal({ open, onClose, apiKeySet, apiKey, onSaved }: Props) {
  const [key, setKey] = useState(apiKey || "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (!open) return null;

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      await api.saveSettings(key.trim());
      setMsg("Saved. Full live intraday data now available for all pairs.");
      onSaved();
    } catch (e) {
      setMsg("Failed to save: " + (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div
        className="card w-full max-w-md p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-100">Data source settings</h2>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-300">✕</button>
        </div>

        <div className="space-y-3 text-sm text-slate-400">
          <p>
            This app is <span className="text-slate-200">keyless by default</span>: it pulls live
            data for <span className="font-mono text-slate-200">EUR/USD</span> and{" "}
            <span className="font-mono text-slate-200">USD/JPY</span> from the Twelve Data demo tier,
            real daily (D1) history for all pairs from the ECB, and clearly-labelled simulated data
            otherwise.
          </p>
          <p>
            Paste a free{" "}
            <a
              href="https://twelvedata.com/pricing"
              target="_blank"
              rel="noreferrer"
              className="text-sky-400 underline underline-offset-2"
            >
              Twelve Data API key
            </a>{" "}
            (800 req/day on the free plan) to unlock live intraday data for every pair.
          </p>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-300">Twelve Data API key</span>
            <input
              type="text"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder={apiKeySet ? "Key stored (hidden)" : "Paste your key…"}
              className="w-full rounded-lg border border-edge bg-slate-900/70 px-3 py-2 font-mono text-xs text-slate-200 outline-none focus:border-sky-500/60"
            />
          </label>

          {msg && <p className="text-xs text-emerald-400">{msg}</p>}

          <div className="flex gap-2 pt-1">
            <button
              onClick={save}
              disabled={busy}
              className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-50"
            >
              {busy ? "Saving…" : "Save key"}
            </button>
            {key && (
              <button
                onClick={() => {
                  setKey("");
                }}
                className="rounded-lg border border-edge px-4 py-2 text-sm text-slate-400 hover:text-slate-200"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
