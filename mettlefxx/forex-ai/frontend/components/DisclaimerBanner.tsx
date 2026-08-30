"use client";

export default function DisclaimerBanner() {
  return (
    <div className="border-b border-amber-500/20 bg-amber-500/[0.06] px-4 py-1.5 text-center text-[11px] leading-snug text-amber-200/80">
      ⚠️ <span className="font-semibold">Educational technical analysis only — not financial advice.</span>{" "}
      Signals are probabilistic model outputs from past price patterns; they can and will be wrong.
      Markets involve substantial risk. Past performance does not guarantee future results.
    </div>
  );
}
