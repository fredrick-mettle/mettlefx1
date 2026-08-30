"use client";

import { useEffect, useRef } from "react";
import {
  createChart,
  ColorType,
  CrosshairMode,
  LineStyle,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import type { AnalysisResponse } from "@/lib/types";

interface Props {
  data: AnalysisResponse | null;
  loading: boolean;
  showEMA: boolean;
  showSMA: boolean;
  showBB: boolean;
  showFib: boolean;
  showLevels: boolean;
}

interface SeriesSet {
  candle: ISeriesApi<"Candlestick">;
  ema20: ISeriesApi<"Line">;
  ema50: ISeriesApi<"Line">;
  sma50: ISeriesApi<"Line">;
  bbUpper: ISeriesApi<"Line">;
  bbMid: ISeriesApi<"Line">;
  bbLower: ISeriesApi<"Line">;
}

const CANDLE_COLORS = {
  up: "#22c55e",
  down: "#f43f5e",
  wickUp: "#22c55e",
  wickDown: "#f43f5e",
};

export default function ChartPanel({
  data,
  loading,
  showEMA,
  showSMA,
  showBB,
  showFib,
  showLevels,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<SeriesSet | null>(null);
  const priceLinesRef = useRef<any[]>([]);

  // create the chart once
  useEffect(() => {
    if (!containerRef.current) return;
    const chart = createChart(containerRef.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#64748b",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "rgba(148,163,184,0.05)" },
        horzLines: { color: "rgba(148,163,184,0.05)" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: "rgba(148,163,184,0.3)", labelBackgroundColor: "#334155" },
        horzLine: { color: "rgba(148,163,184,0.3)", labelBackgroundColor: "#334155" },
      },
      rightPriceScale: { borderColor: "rgba(148,163,184,0.12)" },
      timeScale: {
        borderColor: "rgba(148,163,184,0.12)",
        timeVisible: true,
        secondsVisible: false,
      },
    });

    const candle = chart.addCandlestickSeries({
      ...CANDLE_COLORS,
      borderVisible: false,
      priceLineVisible: false,
    });
    const ema20 = chart.addLineSeries({
      color: "#38bdf8", lineWidth: 2, priceLineVisible: false,
      lastValueVisible: false, crosshairMarkerVisible: false,
    });
    const ema50 = chart.addLineSeries({
      color: "#f59e0b", lineWidth: 2, priceLineVisible: false,
      lastValueVisible: false, crosshairMarkerVisible: false,
    });
    const sma50 = chart.addLineSeries({
      color: "#a78bfa", lineWidth: 1, lineStyle: LineStyle.Dotted,
      priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
    });
    const bbUpper = chart.addLineSeries({
      color: "rgba(148,163,184,0.5)", lineWidth: 1, lineStyle: LineStyle.Dashed,
      priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
    });
    const bbMid = chart.addLineSeries({
      color: "rgba(148,163,184,0.35)", lineWidth: 1, lineStyle: LineStyle.Dashed,
      priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
    });
    const bbLower = chart.addLineSeries({
      color: "rgba(148,163,184,0.5)", lineWidth: 1, lineStyle: LineStyle.Dashed,
      priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
    });

    chartRef.current = chart;
    seriesRef.current = { candle, ema20, ema50, sma50, bbUpper, bbMid, bbLower };

    return () => {
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, []);

  // apply data + overlays whenever they change
  useEffect(() => {
    const chart = chartRef.current;
    const s = seriesRef.current;
    if (!chart || !s || !data) return;

    const times = data.candles.map((c) => c.time as UTCTimestamp);

    const candleData = data.candles.map((c, i) => ({
      time: c.time as UTCTimestamp,
      open: c.open, high: c.high, low: c.low, close: c.close,
    }));
    s.candle.setData(candleData);

    const line = (vals: (number | null)[]) =>
      vals.map((v, i) => ({ time: times[i], value: v as number })).filter((p) => p.value != null);

    s.ema20.setData(showEMA ? line(data.indicators.ema20) : []);
    s.ema50.setData(showEMA ? line(data.indicators.ema50) : []);
    s.sma50.setData(showSMA ? line(data.indicators.sma50) : []);
    s.bbUpper.setData(showBB ? line(data.indicators.bb_upper) : []);
    s.bbMid.setData(showBB ? line(data.indicators.bb_mid) : []);
    s.bbLower.setData(showBB ? line(data.indicators.bb_lower) : []);

    // clear existing price lines
    priceLinesRef.current.forEach((pl) => s.candle.removePriceLine(pl));
    priceLinesRef.current = [];

    const p = data.prediction;
    const lastTime = times[times.length - 1];
    const fibColor = "rgba(168,85,247,0.75)";
    const levelColor = (side: "bull" | "bear") =>
      side === "bull" ? "rgba(34,197,94,0.8)" : "rgba(244,63,94,0.8)";

    if (showFib && p.fibonacci.levels) {
      Object.entries(p.fibonacci.levels).forEach(([label, price]) => {
        priceLinesRef.current.push(
          s.candle.createPriceLine({
            price,
            color: fibColor,
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: `Fib ${label}`,
          }),
        );
      });
    }

    if (showLevels) {
      const side = p.direction === "Bearish" ? "bear" : "bull";
      priceLinesRef.current.push(
        s.candle.createPriceLine({
          price: p.stop_loss,
          color: levelColor(side),
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: "SL",
        }),
        s.candle.createPriceLine({
          price: p.tp1,
          color: levelColor(side),
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: "TP1",
        }),
        s.candle.createPriceLine({
          price: p.tp2,
          color: levelColor(side),
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: "TP2",
        }),
      );
    }

    // direction arrow marker on the last bar
    const arrow =
      p.direction === "Bullish" ? "arrowUp" : p.direction === "Bearish" ? "arrowDown" : "circle";
    const arrowColor =
      p.direction === "Bullish" ? "#22c55e" : p.direction === "Bearish" ? "#f43f5e" : "#64748b";
    s.candle.setMarkers(
      p.direction === "Neutral"
        ? []
        : [
            {
              time: lastTime,
              position: p.direction === "Bullish" ? "belowBar" : "aboveBar",
              color: arrowColor,
              shape: arrow,
              text: `${p.direction} ${p.confidence}%`,
            },
          ],
    );

    chart.timeScale().fitContent();
  }, [data, showEMA, showSMA, showBB, showFib, showLevels]);

  return (
    <div className="relative h-full w-full min-h-[320px]">
      <div ref={containerRef} className="absolute inset-0" />
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#060a13]/60 backdrop-blur-[1px]">
          <div className="flex items-center gap-2 text-sm text-slate-400">
            <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-sky-500 border-t-transparent" />
            Loading candles…
          </div>
        </div>
      )}
    </div>
  );
}
