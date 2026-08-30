"use client";

import { useEffect, useRef } from "react";
import {
  createChart,
  ColorType,
  LineStyle,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import type { AnalysisResponse } from "@/lib/types";

interface Props {
  data: AnalysisResponse | null;
}

function makeChart(el: HTMLDivElement, showTime: boolean): IChartApi {
  return createChart(el, {
    autoSize: true,
    layout: {
      background: { type: ColorType.Solid, color: "transparent" },
      textColor: "#64748b",
      fontSize: 10,
    },
    grid: {
      vertLines: { color: "rgba(148,163,184,0.04)" },
      horzLines: { color: "rgba(148,163,184,0.04)" },
    },
    crosshair: {
      vertLine: { color: "rgba(148,163,184,0.2)", labelBackgroundColor: "#334155" },
      horzLine: { color: "rgba(148,163,184,0.2)", labelBackgroundColor: "#334155" },
    },
    rightPriceScale: { borderColor: "rgba(148,163,184,0.1)", scaleMargins: { top: 0.1, bottom: 0.1 } },
    timeScale: {
      visible: showTime,
      borderColor: "rgba(148,163,184,0.1)",
      timeVisible: showTime,
      secondsVisible: false,
    },
  });
}

export default function SubPanels({ data }: Props) {
  const rsiRef = useRef<HTMLDivElement>(null);
  const macdRef = useRef<HTMLDivElement>(null);
  const stochRef = useRef<HTMLDivElement>(null);

  const charts = useRef<{
    rsi: { chart: IChartApi; line: ISeriesApi<"Line"> };
    macd: { chart: IChartApi; hist: ISeriesApi<"Histogram">; macd: ISeriesApi<"Line">; sig: ISeriesApi<"Line"> };
    stoch: { chart: IChartApi; k: ISeriesApi<"Line">; d: ISeriesApi<"Line"> };
  } | null>(null);

  useEffect(() => {
    if (!rsiRef.current || !macdRef.current || !stochRef.current) return;

    const rsiChart = makeChart(rsiRef.current, false);
    const rsiLine = rsiChart.addLineSeries({
      color: "#c084fc", lineWidth: 2, priceLineVisible: false,
      lastValueVisible: false, crosshairMarkerVisible: false,
    });
    rsiLine.createPriceLine({ price: 70, color: "rgba(244,63,94,0.4)", lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: "" });
    rsiLine.createPriceLine({ price: 30, color: "rgba(34,197,94,0.4)", lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: "" });

    const macdChart = makeChart(macdRef.current, false);
    const hist = macdChart.addHistogramSeries({ priceLineVisible: false, lastValueVisible: false });
    const macdLine = macdChart.addLineSeries({ color: "#38bdf8", lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    const sigLine = macdChart.addLineSeries({ color: "#f59e0b", lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });

    const stochChart = makeChart(stochRef.current, true);
    const stochK = stochChart.addLineSeries({ color: "#38bdf8", lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    const stochD = stochChart.addLineSeries({ color: "#f59e0b", lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    stochK.createPriceLine({ price: 80, color: "rgba(244,63,94,0.35)", lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: "" });
    stochK.createPriceLine({ price: 20, color: "rgba(34,197,94,0.35)", lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: "" });

    charts.current = {
      rsi: { chart: rsiChart, line: rsiLine },
      macd: { chart: macdChart, hist, macd: macdLine, sig: sigLine },
      stoch: { chart: stochChart, k: stochK, d: stochD },
    };

    return () => {
      rsiChart.remove();
      macdChart.remove();
      stochChart.remove();
      charts.current = null;
    };
  }, []);

  useEffect(() => {
    const c = charts.current;
    if (!c || !data) return;

    const times = data.candles.map((t) => t.time as UTCTimestamp);
    const line = (vals: (number | null)[]) =>
      vals.map((v, i) => ({ time: times[i], value: v as number })).filter((p) => p.value != null);

    c.rsi.line.setData(line(data.indicators.rsi));

    c.macd.hist.setData(
      data.indicators.macd_hist.map((v, i) => ({
        time: times[i],
        value: v as number,
        color: (v ?? 0) >= 0 ? "rgba(34,197,94,0.55)" : "rgba(244,63,94,0.55)",
      })).filter((p) => p.value != null),
    );
    c.macd.macd.setData(line(data.indicators.macd));
    c.macd.sig.setData(line(data.indicators.macd_signal));

    c.stoch.k.setData(line(data.indicators.stoch_k));
    c.stoch.d.setData(line(data.indicators.stoch_d));

    c.rsi.chart.timeScale().fitContent();
    c.macd.chart.timeScale().fitContent();
    c.stoch.chart.timeScale().fitContent();
  }, [data]);

  const label = "mb-1 px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500";

  return (
    <div className="grid grid-cols-1 gap-3">
      <div>
        <div className={label}>RSI (14) — overbought &gt;70 / oversold &lt;30</div>
        <div className="h-20"><div ref={rsiRef} className="h-full w-full" /></div>
      </div>
      <div>
        <div className={label}>MACD (12,26,9)</div>
        <div className="h-20"><div ref={macdRef} className="h-full w-full" /></div>
      </div>
      <div>
        <div className={label}>Stochastic (14,3,3)</div>
        <div className="h-20"><div ref={stochRef} className="h-full w-full" /></div>
      </div>
    </div>
  );
}
